/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { describe, expect, it } from "vite-plus/test";

import { lint } from "../test/lint.ts";

const row = (jsx: string) => lint("file-kind-icon", `export const Row = () => ${jsx};`);

describe("hyperlocalise/file-kind-icon", () => {
  it.each([
    "<Row><FileKindIcon path={file.path} /><Text>{file.path}</Text></Row>",
    // An action or a kind of thing, with no file named.
    "<Button><FileIcon /><FormattedMessage {...messages.openFile} /></Button>",
    "<Step icon={<FileTextIcon />} title={<FormattedMessage {...messages.title} />} />",
    "<Row><FileIcon /><Text>{resource.name}</Text></Row>",
    "<Row><FolderIcon /><Text>{node.name}</Text></Row>",
    // Several files.
    "<Pill icon={<FilesIcon />} value={firstPath} />",
    // The path is used, not shown.
    "<Row><FileIcon /><Link href={file.path}>{label}</Link></Row>",
    "<Step icon={<FileTextIcon />} href={projectPath} title={title} />",
  ])("allows %s", (jsx) => {
    expect(row(jsx)).toEqual([]);
  });

  it.each([
    "<Row><FileIcon /><Text>{file.sourcePath}</Text></Row>",
    "<Row><FileTextIcon /><MiddleCutText>{file.name}</MiddleCutText></Row>",
    '<Row><ProjectFilesIcon />{path.split("/").at(-1)}</Row>',
    "<Row>{isFolder ? <FolderIcon /> : <FileIcon />}<Text>{node.name}</Text></Row>",
    "<Pill icon={<FileIcon />} value={sourcePath ?? placeholder} />",
    "<Pill icon={<FilePdfIcon />}>{attachment.filename}</Pill>",
    "options.map((path) => ({ icon: <FileIcon />, label: path }))",
  ])("reports %s", (jsx) => {
    expect(row(jsx)).toHaveLength(1);
  });
});
