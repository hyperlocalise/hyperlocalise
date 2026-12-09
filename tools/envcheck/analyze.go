package main

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// Site is a file:line location of an env read.
type Site struct {
	File string
	Line int
}

// Fallback records why an env is safe to miss in prod.
type Fallback struct {
	Kind   string `json:"kind"` // default|helper|chain|derived
	Detail string `json:"detail"`
}

// Finding is one env read site with its fallback verdict.
type Finding struct {
	Env      string
	Fallback *Fallback // nil means required
	Site     Site
}

// helperSuffix marks fallback helpers: first non-empty wins, so an
// os.Getenv passed alongside another argument has a fallback.
const helperSuffix = "FirstNonEmpty"

// trimWrappers are pure string transforms peeled to find the env read.
var trimWrappers = map[string]bool{
	"TrimSpace": true, "Trim": true, "TrimLeft": true,
	"TrimRight": true, "TrimSuffix": true, "TrimPrefix": true,
	"ToLower": true, "ToUpper": true,
}

type analyzer struct {
	fset     *token.FileSet
	root     string
	consts   map[string]string
	holders  map[string]string // var -> env, function scope
	okVars   map[string]string // ok-var -> env, for LookupEnv
	findings []Finding
	warned   map[string]bool
	warnings []string
}

func isEnvName(s string) bool {
	if len(s) < 3 {
		return false
	}
	for _, r := range s {
		if r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '_' {
			continue
		}
		return false
	}
	return true
}

func listGoFiles(dir string) ([]string, error) {
	var out []string
	err := filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() || !strings.HasSuffix(p, ".go") || strings.HasSuffix(p, "_test.go") {
			return nil
		}
		out = append(out, p)
		return nil
	})
	return out, err
}

func (a *analyzer) site(path string, n ast.Node) Site {
	rel, err := filepath.Rel(a.root, path)
	if err != nil {
		rel = path
	}
	return Site{File: rel, Line: a.fset.Position(n.Pos()).Line}
}

func (a *analyzer) warn(msg string) {
	if a.warned[msg] {
		return
	}
	a.warned[msg] = true
	a.warnings = append(a.warnings, msg)
}

// collectConsts maps package-level Name = "LITERAL" for ident resolution.
func collectConsts(files []*ast.File) map[string]string {
	out := map[string]string{}
	for _, f := range files {
		for _, decl := range f.Decls {
			gen, ok := decl.(*ast.GenDecl)
			if !ok {
				continue
			}
			for _, spec := range gen.Specs {
				vs, ok := spec.(*ast.ValueSpec)
				if !ok || len(vs.Names) != 1 || len(vs.Values) != 1 {
					continue
				}
				lit, ok := vs.Values[0].(*ast.BasicLit)
				if !ok {
					continue
				}
				if s, err := strconv.Unquote(lit.Value); err == nil {
					out[vs.Names[0].Name] = s
				}
			}
		}
	}
	return out
}

func isOsGetenv(call *ast.CallExpr) (string, bool) {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return "", false
	}
	pkg, ok := sel.X.(*ast.Ident)
	if !ok || pkg.Name != "os" {
		return "", false
	}
	if sel.Sel.Name != "Getenv" && sel.Sel.Name != "LookupEnv" {
		return "", false
	}
	return sel.Sel.Name, true
}

// unwrapEnv peels pure string transforms to find os.Getenv("LIT").
func unwrapEnv(expr ast.Expr, consts map[string]string) (string, bool) {
	if call, ok := expr.(*ast.CallExpr); ok {
		if _, ok := isOsGetenv(call); ok && len(call.Args) == 1 {
			return resolveEnvArg(call.Args[0], consts)
		}
		if sel, ok := call.Fun.(*ast.SelectorExpr); ok && trimWrappers[sel.Sel.Name] && len(call.Args) > 0 {
			return unwrapEnv(call.Args[0], consts)
		}
	}
	return "", false
}

func resolveEnvArg(arg ast.Expr, consts map[string]string) (string, bool) {
	switch e := arg.(type) {
	case *ast.BasicLit:
		s, err := strconv.Unquote(e.Value)
		if err != nil || !isEnvName(s) {
			return "", false
		}
		return s, true
	case *ast.Ident:
		if s, ok := consts[e.Name]; ok && isEnvName(s) {
			return s, true
		}
	}
	return "", false
}

func funcName(call *ast.CallExpr) string {
	switch f := call.Fun.(type) {
	case *ast.SelectorExpr:
		return f.Sel.Name
	case *ast.Ident:
		return f.Name
	}
	return ""
}

// siblingEnvs collects literal env names read anywhere inside expr.
func siblingEnvs(expr ast.Expr) []string {
	var out []string
	ast.Inspect(expr, func(n ast.Node) bool {
		call, ok := n.(*ast.CallExpr)
		if !ok {
			return true
		}
		if _, ok := isOsGetenv(call); ok && len(call.Args) == 1 {
			if lit, ok := call.Args[0].(*ast.BasicLit); ok {
				if s, err := strconv.Unquote(lit.Value); err == nil && isEnvName(s) {
					out = append(out, s)
				}
			}
		}
		return true
	})
	return out
}

// classifyDefault reports whether an expression is a concrete fallback.
func classifyDefault(expr ast.Expr) (kind, detail string, ok bool) {
	switch e := expr.(type) {
	case *ast.BasicLit:
		if e.Kind == token.STRING {
			if s, err := strconv.Unquote(e.Value); err == nil && s != "" {
				return "default", fmt.Sprintf("%q", s), true
			}
		}
		return "", "", false
	case *ast.Ident:
		if e.Name == "nil" || e.Name == "true" || e.Name == "false" {
			return "", "", false
		}
		return "default", e.Name, true
	case *ast.SelectorExpr:
		return "default", selectorString(e), true
	case *ast.CallExpr:
		name := funcName(e)
		if strings.HasSuffix(name, helperSuffix) {
			if hasNonGetenvArg(e) {
				return "helper", name, true
			}
			return "", "", false
		}
		if others := siblingEnvs(e); len(others) > 0 {
			return "chain", "falls back to " + strings.Join(others, ", "), true
		}
		if name == "" {
			return "", "", false
		}
		return "derived", name, true
	}
	return "", "", false
}

// hasNonGetenvArg reports whether the call has an argument that could serve
// as the fallback (anything but another os.Getenv).
func hasNonGetenvArg(call *ast.CallExpr) bool {
	for _, arg := range call.Args {
		if c, ok := arg.(*ast.CallExpr); ok {
			if _, isGetenv := isOsGetenv(c); isGetenv {
				continue
			}
		}
		return true
	}
	return false
}

func selectorString(e ast.Expr) string {
	switch v := e.(type) {
	case *ast.Ident:
		return v.Name
	case *ast.SelectorExpr:
		return selectorString(v.X) + "." + v.Sel.Name
	}
	return "expr"
}

// analyzeDirFiles scans one package directory: package-level reads plus
// every function body (two passes: register holders and reads, then
// fallbacks). When keep is non-nil, only those basenames are analyzed
// although consts still come from the whole package.
func (a *analyzer) analyzeDirFiles(dir string, keep map[string]bool) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	var files []string
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".go") || strings.HasSuffix(e.Name(), "_test.go") {
			continue
		}
		if keep != nil && !keep[e.Name()] {
			continue
		}
		files = append(files, filepath.Join(dir, e.Name()))
	}
	var parsed []*ast.File
	paths := map[*ast.File]string{}
	for _, p := range files {
		src, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		f, err := parser.ParseFile(a.fset, p, src, 0)
		if err != nil {
			a.warn("parse " + p + ": " + err.Error())
			continue
		}
		parsed = append(parsed, f)
		paths[f] = p
	}
	a.consts = collectConsts(parsed)
	for _, f := range parsed {
		path := paths[f]
		for _, decl := range f.Decls {
			switch d := decl.(type) {
			case *ast.GenDecl:
				// Package-level var x = os.Getenv("FOO") runs at init.
				for _, spec := range d.Specs {
					vs, ok := spec.(*ast.ValueSpec)
					if !ok {
						continue
					}
					for _, v := range vs.Values {
						if env, ok := unwrapEnv(v, a.consts); ok {
							a.record(path, env, v)
						}
					}
				}
			case *ast.FuncDecl:
				if d.Body == nil {
					continue
				}
				a.holders = map[string]string{}
				a.okVars = map[string]string{}
				a.passCollect(path, d.Body)
				a.passFallback(path, d.Body)
			}
		}
	}
	return nil
}

// passCollect registers holder vars and records every read.
func (a *analyzer) passCollect(path string, body *ast.BlockStmt) {
	var stack []ast.Node
	ast.Inspect(body, func(n ast.Node) bool {
		if n == nil {
			stack = stack[:len(stack)-1]
			return true
		}
		stack = append(stack, n)
		switch x := n.(type) {
		case *ast.AssignStmt:
			a.collectAssign(path, x)
		case *ast.CallExpr:
			if fn, ok := isOsGetenv(x); ok && len(x.Args) == 1 {
				env, ok := resolveEnvArg(x.Args[0], a.consts)
				if !ok {
					if id, isIdent := x.Args[0].(*ast.Ident); isIdent {
						a.warn(path + ": unresolved env ident " + id.Name + " (" + fn + ")")
					}
					return true
				}
				a.record(path, env, x)
				a.checkHelper(path, env, x, stack)
			}
		}
		return true
	})
}

// collectAssign registers v := os.Getenv("X") and v, ok := os.LookupEnv.
func (a *analyzer) collectAssign(path string, s *ast.AssignStmt) {
	if len(s.Lhs) == 1 && len(s.Rhs) == 1 {
		id, ok := s.Lhs[0].(*ast.Ident)
		if !ok {
			return
		}
		// First read wins: later assignments are defaults, not new reads.
		if _, exists := a.holders[id.Name]; exists {
			return
		}
		if env, ok := unwrapEnv(s.Rhs[0], a.consts); ok {
			a.holders[id.Name] = env
		}
		return
	}
	if len(s.Lhs) == 2 && len(s.Rhs) == 1 {
		call, ok := s.Rhs[0].(*ast.CallExpr)
		if !ok {
			return
		}
		fn, ok := isOsGetenv(call)
		if !ok || fn != "LookupEnv" || len(call.Args) != 1 {
			return
		}
		env, ok := resolveEnvArg(call.Args[0], a.consts)
		if !ok {
			return
		}
		if v, ok := s.Lhs[0].(*ast.Ident); ok {
			if _, exists := a.holders[v.Name]; !exists {
				a.holders[v.Name] = env
			}
		}
		if o, ok := s.Lhs[1].(*ast.Ident); ok {
			if _, exists := a.okVars[o.Name]; !exists {
				a.okVars[o.Name] = env
			}
		}
	}
}

// checkHelper flags reads wrapped in a fallback helper with siblings.
func (a *analyzer) checkHelper(path, env string, call *ast.CallExpr, stack []ast.Node) {
	for i := len(stack) - 1; i >= 0; i-- {
		parent, ok := stack[i].(*ast.CallExpr)
		if !ok || parent == call {
			continue
		}
		if !strings.HasSuffix(funcName(parent), helperSuffix) {
			continue
		}
		if hasNonGetenvSibling(parent, call) {
			a.flagFallback(path, env, "helper", funcName(parent), call)
		}
		return
	}
}

func hasNonGetenvSibling(call, inner *ast.CallExpr) bool {
	for _, arg := range call.Args {
		c, ok := arg.(*ast.CallExpr)
		if ok && c == inner {
			continue
		}
		if ok {
			if _, isGetenv := isOsGetenv(c); isGetenv {
				continue
			}
		}
		return true
	}
	return false
}

// passFallback resolves if-empty and if-not-ok patterns to fallbacks.
func (a *analyzer) passFallback(path string, body *ast.BlockStmt) {
	a.passFallbackStmts(path, body.List)
}

func (a *analyzer) passFallbackStmts(path string, stmts []ast.Stmt) {
	for i, stmt := range stmts {
		s, ok := stmt.(*ast.IfStmt)
		if !ok {
			a.descendStmt(path, stmt)
			continue
		}
		var rest []ast.Stmt
		if i+1 < len(stmts) {
			rest = stmts[i+1:]
		}
		a.checkIf(path, s, rest)
		a.passFallbackStmts(path, s.Body.List)
		if s.Else != nil {
			switch e := s.Else.(type) {
			case *ast.BlockStmt:
				a.passFallbackStmts(path, e.List)
			case *ast.IfStmt:
				a.checkIf(path, e, nil)
				a.passFallbackStmts(path, e.Body.List)
			}
		}
	}
}

// descendStmt recurses into nested blocks for ifs inside loops and switches.
func (a *analyzer) descendStmt(path string, stmt ast.Stmt) {
	var lists [][]ast.Stmt
	switch s := stmt.(type) {
	case *ast.ForStmt:
		lists = append(lists, s.Body.List)
	case *ast.RangeStmt:
		lists = append(lists, s.Body.List)
	case *ast.SwitchStmt:
		if s.Body != nil {
			for _, c := range s.Body.List {
				if cc, ok := c.(*ast.CaseClause); ok {
					lists = append(lists, cc.Body)
				}
			}
		}
	case *ast.TypeSwitchStmt:
		if s.Body != nil {
			for _, c := range s.Body.List {
				if cc, ok := c.(*ast.CaseClause); ok {
					lists = append(lists, cc.Body)
				}
			}
		}
	}
	for _, l := range lists {
		a.passFallbackStmts(path, l)
	}
}

func (a *analyzer) checkIf(path string, s *ast.IfStmt, rest []ast.Stmt) {
	// if !ok { v = <default> } for LookupEnv.
	if un, ok := s.Cond.(*ast.UnaryExpr); ok {
		if id, ok := un.X.(*ast.Ident); ok {
			if env, ok := a.okVars[id.Name]; ok {
				if holder := a.valueHolder(env, id.Name); holder != "" {
					a.checkDefaultBody(path, s.Body, env, holder)
				}
			}
		}
		return
	}
	bin, ok := s.Cond.(*ast.BinaryExpr)
	if !ok {
		return
	}
	switch bin.Op {
	case token.EQL:
		// if holder == "" { holder = <default> } / { return <default> }.
		holder, env, ok := a.emptyCompared(bin)
		if !ok {
			return
		}
		a.transferHolder(s.Body, holder, env)
		a.checkDefaultBody(path, s.Body, env, holder)
	case token.NEQ:
		// if holder != "" { return holder } with a defaulted fallthrough
		// return: the fallthrough is the fallback.
		holder, env, ok := a.nonEmptyCompared(bin)
		if !ok || !returnsHolder(s.Body, holder) {
			return
		}
		for _, r := range rest {
			ret, ok := r.(*ast.ReturnStmt)
			if !ok || len(ret.Results) != 1 {
				break
			}
			if kind, detail, ok := classifyDefault(ret.Results[0]); ok && kind != "derived" {
				a.flagFallback(path, env, kind, detail, ret.Results[0])
			}
			break
		}
	}
}

// transferHolder tracks chained reassignment (holder = Getenv(OTHER)) so
// later empty-checks apply to the new env.
func (a *analyzer) transferHolder(body *ast.BlockStmt, holder, env string) {
	if body == nil || holder == "" {
		return
	}
	for _, stmt := range body.List {
		s, ok := stmt.(*ast.AssignStmt)
		if !ok || len(s.Lhs) != 1 || len(s.Rhs) != 1 {
			continue
		}
		if id, ok := s.Lhs[0].(*ast.Ident); !ok || id.Name != holder {
			continue
		}
		for _, other := range siblingEnvs(s.Rhs[0]) {
			if other != env {
				a.holders[holder] = other
				return
			}
		}
	}
}

// nonEmptyCompared returns holder and env when cond is holder != "".
func (a *analyzer) nonEmptyCompared(bin *ast.BinaryExpr) (string, string, bool) {
	if lit, ok := bin.Y.(*ast.BasicLit); ok && lit.Value == `""` {
		if id, ok := bin.X.(*ast.Ident); ok {
			if env, ok := a.holders[id.Name]; ok {
				return id.Name, env, true
			}
		}
	}
	if lit, ok := bin.X.(*ast.BasicLit); ok && lit.Value == `""` {
		if id, ok := bin.Y.(*ast.Ident); ok {
			if env, ok := a.holders[id.Name]; ok {
				return id.Name, env, true
			}
		}
	}
	return "", "", false
}

// returnsHolder reports whether body is a single return of the holder.
func returnsHolder(body *ast.BlockStmt, holder string) bool {
	if body == nil || len(body.List) != 1 {
		return false
	}
	ret, ok := body.List[0].(*ast.ReturnStmt)
	if !ok || len(ret.Results) != 1 {
		return false
	}
	return exprUsesIdent(ret.Results[0], holder)
}

func exprUsesIdent(e ast.Expr, name string) bool {
	found := false
	ast.Inspect(e, func(n ast.Node) bool {
		if id, ok := n.(*ast.Ident); ok && id.Name == name {
			found = true
			return false
		}
		return true
	})
	return found
}

// valueHolder returns a value var holding env that is not itself an ok var.
func (a *analyzer) valueHolder(env, skip string) string {
	for h, e := range a.holders {
		if e == env && h != skip {
			if _, isOk := a.okVars[h]; !isOk {
				return h
			}
		}
	}
	return ""
}

// emptyCompared returns holder and env when cond is holder == "".
func (a *analyzer) emptyCompared(bin *ast.BinaryExpr) (string, string, bool) {
	if lit, ok := bin.Y.(*ast.BasicLit); ok && lit.Value == `""` {
		if id, ok := bin.X.(*ast.Ident); ok {
			if env, ok := a.holders[id.Name]; ok {
				return id.Name, env, true
			}
		}
	}
	if lit, ok := bin.X.(*ast.BasicLit); ok && lit.Value == `""` {
		if id, ok := bin.Y.(*ast.Ident); ok {
			if env, ok := a.holders[id.Name]; ok {
				return id.Name, env, true
			}
		}
	}
	return "", "", false
}

// checkDefaultBody looks for holder = <default> or return <default>.
func (a *analyzer) checkDefaultBody(path string, body *ast.BlockStmt, env, holder string) {
	if body == nil {
		return
	}
	for _, stmt := range body.List {
		switch s := stmt.(type) {
		case *ast.AssignStmt:
			if holder == "" || len(s.Lhs) != 1 || len(s.Rhs) != 1 {
				continue
			}
			id, ok := s.Lhs[0].(*ast.Ident)
			if !ok || id.Name != holder {
				continue
			}
			if kind, detail, ok := classifyDefault(s.Rhs[0]); ok {
				a.flagFallback(path, env, kind, detail, s.Rhs[0])
				return
			}
		case *ast.ReturnStmt:
			if len(s.Results) != 1 {
				continue
			}
			if kind, detail, ok := classifyDefault(s.Results[0]); ok {
				a.flagFallback(path, env, kind, detail, s.Results[0])
				return
			}
		}
	}
}

func (a *analyzer) record(path, env string, n ast.Node) {
	a.findings = append(a.findings, Finding{Env: env, Site: a.site(path, n)})
}

func (a *analyzer) flagFallback(_, env, kind, detail string, _ ast.Node) {
	for i := range a.findings {
		if a.findings[i].Env == env && a.findings[i].Fallback == nil {
			a.findings[i].Fallback = &Fallback{Kind: kind, Detail: detail}
		}
	}
}
