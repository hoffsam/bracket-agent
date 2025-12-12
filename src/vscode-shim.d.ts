/**
 * This file provides a minimal set of ambient declarations for the `vscode`
 * module so that TypeScript can compile the extension without having the
 * actual VS Code type definitions installed. When building your extension in
 * a real environment, install `@types/vscode` and remove this shim.
 */
declare module 'vscode' {
  export const window: any;
  export const workspace: any;
  export const commands: any;
  export const Position: any;
  export const Range: any;
  export const Selection: any;
  export const ExtensionContext: any;
  export const TextEditor: any;
  export const TextEditorEdit: any;
  export const TextDocument: any;
}