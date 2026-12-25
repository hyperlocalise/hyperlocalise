import { contentEditorDocumentMswHandlers } from "../src/packages/content-editor/editing-text-files/document-msw-handlers";
import { contentEditorOfficeMswHandlers } from "../src/packages/content-editor/editing-office-files/office-msw-handlers";

export const mswHandlers = [...contentEditorDocumentMswHandlers, ...contentEditorOfficeMswHandlers];
