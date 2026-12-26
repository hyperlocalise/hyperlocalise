package harmoniaservice

import (
	"testing"

	pb "github.com/hyperlocalise/hyperlocalise/proto/harmonia/v1"
	"github.com/stretchr/testify/require"
)

// The database would refuse these with an error that the client takes for an outage, so it would
// send them for ever.
func TestValidQueryIntent(t *testing.T) {
	const id = "11111111-1111-4111-8111-111111111111"
	create := func(change func(*pb.CreateQuery)) *pb.Mutation {
		query := &pb.CreateQuery{QueryId: id, ProjectId: "project", Title: "Title", Values: map[string]string{"priority": `"P0"`}}
		change(query)
		return &pb.Mutation{Intent: &pb.Mutation_CreateQuery{CreateQuery: query}}
	}
	reply := func(change func(*pb.AddQueryReply)) *pb.Mutation {
		reply := &pb.AddQueryReply{QueryId: id, ReplyId: id, Body: "Body"}
		change(reply)
		return &pb.Mutation{Intent: &pb.Mutation_AddQueryReply{AddQueryReply: reply}}
	}
	status := func(value string) *pb.Mutation {
		return &pb.Mutation{Intent: &pb.Mutation_SetQueryStatus{SetQueryStatus: &pb.SetQueryStatus{QueryId: id, Status: value}}}
	}
	update := func(change *pb.UpdateQuery) *pb.Mutation {
		change.QueryId = id
		return &pb.Mutation{Intent: &pb.Mutation_UpdateQuery{UpdateQuery: change}}
	}
	value := func(json string) *pb.Mutation {
		return &pb.Mutation{Intent: &pb.Mutation_SetQueryValue{SetQueryValue: &pb.SetQueryValue{QueryId: id, ColumnKey: "note", Value: json}}}
	}
	for name, tc := range map[string]struct {
		mutation *pb.Mutation
		want     bool
	}{
		"query":                    {create(func(*pb.CreateQuery) {}), true},
		"query without an id":      {create(func(c *pb.CreateQuery) { c.QueryId = "" }), false},
		"assignee not an id":       {create(func(c *pb.CreateQuery) { c.AssigneeUserId = "ada" }), false},
		"NUL in the title":         {create(func(c *pb.CreateQuery) { c.Title = "a\x00" }), false},
		"NUL in a value":           {create(func(c *pb.CreateQuery) { c.Values["note"] = `"\u0000"` }), false},
		"reply":                    {reply(func(*pb.AddQueryReply) {}), true},
		"parent not an id":         {reply(func(r *pb.AddQueryReply) { r.ParentId = "first" }), false},
		"mention not an id":        {reply(func(r *pb.AddQueryReply) { r.MentionedUserIds = []string{"ada"} }), false},
		"status":                   {status("wont_fix"), true},
		"unknown status":           {status("done"), false},
		"change":                   {update(&pb.UpdateQuery{Title: new("Title"), AssigneeUserId: new("")}), true},
		"change to no status":      {update(&pb.UpdateQuery{Status: new("")}), false},
		"new assignee not an id":   {update(&pb.UpdateQuery{AssigneeUserId: new("ada")}), false},
		"string not an id":         {update(&pb.UpdateQuery{TranslationKeyId: new("cart.title")}), false},
		"NUL in the description":   {update(&pb.UpdateQuery{Description: new("a\x00")}), false},
		"value":                    {value(`"Ask Ada"`), true},
		"cleared value":            {value("null"), true},
		"value that is not JSON":   {value("Ask Ada"), false},
		"no value":                 {value(""), false},
		"escaped NUL in the value": {value(`"\u0000"`), false},
		"not a query's change":     {&pb.Mutation{Intent: &pb.Mutation_AddComment{AddComment: &pb.AddComment{}}}, false},
	} {
		t.Run(name, func(t *testing.T) { require.Equal(t, tc.want, validQueryIntent(tc.mutation)) })
	}
}

// A field that the client left out stays as it is, and an empty one is cleared.
func TestChangedField(t *testing.T) {
	require.False(t, changed(nil).Present)
	require.True(t, changed(new("")).Present)
	require.Nil(t, changed(new("")).Value)
	require.Equal(t, "fr", *changed(new("fr")).Value)
}

func TestColumnValues(t *testing.T) {
	values, err := columnValues([]byte(`{"priority": "P0", "tags": ["a", "b"], "note": null}`))
	require.NoError(t, err)
	require.Equal(t, `"P0"`, values["priority"])
	require.JSONEq(t, `["a","b"]`, values["tags"])
	require.Equal(t, "null", values["note"])
	values, err = columnValues(nil)
	require.NoError(t, err)
	require.Empty(t, values)
}
