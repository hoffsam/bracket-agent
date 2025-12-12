import * as vscode from 'vscode';

// Default bracket pairs used when cycling or removing any type. Users can override this
// list via the `bracketCommands.pairs` configuration setting. Each entry should
// be a two‑character string where the first character is the opening bracket and
// the second character is the closing bracket.
const DEFAULT_PAIRS = ['()', '[]', '{}', '<>'];

/**
 * Retrieve the list of bracket pairs from user configuration. Falls back to
 * DEFAULT_PAIRS if none are configured. A malformed configuration will be
 * ignored in favor of the defaults.
 */
function getConfiguredPairs(): string[] {
  const config = vscode.workspace.getConfiguration('bracketCommands');
  const pairs: any = config.get('pairs', DEFAULT_PAIRS);
  // ensure each entry is a 2‑char string
  const valid = (pairs as string[]).filter((p: string) => typeof p === 'string' && p.length === 2);
  return valid.length > 0 ? valid : DEFAULT_PAIRS;
}

/**
 * Wrap the provided selection with the given bracket characters.
 *
 * @param editor The active text editor
 * @param edit The edit builder used to apply changes
 * @param openChar The opening bracket character (e.g. '(')
 * @param closeChar The closing bracket character (e.g. ')')
 * @param selection The selection to wrap
 */
function wrapWith(
  editor: any,
  edit: any,
  openChar: string,
  closeChar: string,
  selection: any
): void {
  const text = editor.document.getText(selection);
  edit.replace(selection, `${openChar}${text}${closeChar}`);
}

/**
 * Find the nearest surrounding bracket pair relative to the given cursor position.
 *
 * This scans leftwards to find the most recently opened bracket of the allowed types
 * and rightwards to find the corresponding closing bracket. Only the bracket types
 * in `pairs` are considered; other characters do not affect the search.
 *
 * @param document The text document being scanned
 * @param position The anchor position around which to search
 * @param pairs List of bracket pair definitions, each with `open` and `close` chars
 * @returns The positions of the open and close bracket along with the index of the
 *          pair in the pairs array; or null if none are found
 */
function findNearestPair(
  document: any,
  position: any,
  pairs: { open: string; close: string }[]
): { openPos: any; closePos: any; typeIndex: number } | null {
  const docText = document.getText();
  const offset = document.offsetAt(position);
  let nearest: { openPos: any; closePos: any; typeIndex: number } | null = null;

  // For each bracket type, attempt to find a matching pair surrounding the cursor.
  // We always choose the pair whose opening bracket is nearest to the cursor on the left.
  for (let typeIndex = 0; typeIndex < pairs.length; typeIndex++) {
    const { open, close } = pairs[typeIndex];
    let openPos: any | undefined;

    // Scan leftwards from the cursor to find the opening bracket
    let stack = 0;
    for (let i = offset - 1; i >= 0; i--) {
      const ch = docText[i];
      if (ch === open && stack === 0) {
        openPos = document.positionAt(i);
        break;
      } else if (ch === open) {
        // encountering the same opening bracket when stack>0 implies nested pair to skip
        stack--;
      } else if (ch === close) {
        stack++;
      }
    }
    if (!openPos) {
      continue;
    }

    // Scan rightwards from the cursor to find the closing bracket
    stack = 0;
    let closePos: any | undefined;
    for (let i = offset; i < docText.length; i++) {
      const ch = docText[i];
      if (ch === close && stack === 0) {
        closePos = document.positionAt(i);
        break;
      } else if (ch === close) {
        stack--;
      } else if (ch === open) {
        stack++;
      }
    }
    if (!closePos) {
      continue;
    }

    // Keep track of the nearest pair (largest openPos offset but still <= cursor)
    if (
      !nearest ||
      document.offsetAt(openPos) > document.offsetAt(nearest.openPos)
    ) {
      nearest = { openPos, closePos, typeIndex };
    }
  }
  return nearest;
}

/**
 * This method is called when the extension is activated. It registers all the
 * commands declared in package.json and ties them to the relevant functions.
 */
export function activate(context: any) {
  console.log('Bracket Commands extension activating');
  // Helper to register wrap commands for specific bracket types
  function registerAddCommand(
    command: string,
    openChar: string,
    closeChar: string
  ): void {
    const disposable = vscode.commands.registerTextEditorCommand(
      command,
      (editor, edit) => {
        editor.selections.forEach(sel => {
          wrapWith(editor, edit, openChar, closeChar, sel);
        });
      }
    );
    context.subscriptions.push(disposable);
  }

  // Register commands to add brackets
  registerAddCommand('bracketCommands.addParentheses', '(', ')');
  registerAddCommand('bracketCommands.addSquareBrackets', '[', ']');
  registerAddCommand('bracketCommands.addCurlyBraces', '{', '}');
  registerAddCommand('bracketCommands.addAngleBrackets', '<', '>');

  // Command to cycle bracket types
  const cycleDisposable = vscode.commands.registerTextEditorCommand(
    'bracketCommands.cycleBracket',
    (editor, edit) => {
      const pairs = getConfiguredPairs();
      // transform pairs into an array of objects for scanning
      const pairObjects = pairs.map(p => ({ open: p[0], close: p[1] }));
      editor.selections.forEach(sel => {
        const pos = sel.active;
        const nearest = findNearestPair(
          editor.document,
          pos,
          pairObjects
        );
        if (nearest) {
          const nextIndex = (nearest.typeIndex + 1) % pairObjects.length;
          const nextPair = pairObjects[nextIndex];
          // Replace the opening bracket
          edit.replace(
            new vscode.Range(nearest.openPos, nearest.openPos.translate(0, 1)),
            nextPair.open
          );
          // Replace the closing bracket
          edit.replace(
            new vscode.Range(nearest.closePos, nearest.closePos.translate(0, 1)),
            nextPair.close
          );
        }
      });
    }
  );
  context.subscriptions.push(cycleDisposable);

  // Helper to register remove commands. If openChar and closeChar are null, this
  // registers a command that removes the nearest bracket pair of any type.
  function registerRemoveCommand(
    command: string,
    openChar: string | null,
    closeChar: string | null
  ): void {
    const disposable = vscode.commands.registerTextEditorCommand(
      command,
      (editor, edit) => {
        editor.selections.forEach(sel => {
          const pos = sel.active;
          const configuredPairs = getConfiguredPairs().map(p => ({
            open: p[0],
            close: p[1],
          }));
          let targetPairs;
          if (openChar && closeChar) {
            // narrow to a specific pair
            targetPairs = configuredPairs.filter(
              p => p.open === openChar && p.close === closeChar
            );
          } else {
            targetPairs = configuredPairs;
          }
          const result = findNearestPair(
            editor.document,
            pos,
            targetPairs
          );
          if (result) {
            // Delete closing bracket first to avoid shifting positions
            edit.delete(
              new vscode.Range(
                result.closePos,
                result.closePos.translate(0, 1)
              )
            );
            edit.delete(
              new vscode.Range(
                result.openPos,
                result.openPos.translate(0, 1)
              )
            );
          }
        });
      }
    );
    context.subscriptions.push(disposable);
  }

  // Register remove commands for each bracket type and for any type
  registerRemoveCommand('bracketCommands.removeParentheses', '(', ')');
  registerRemoveCommand('bracketCommands.removeSquareBrackets', '[', ']');
  registerRemoveCommand('bracketCommands.removeCurlyBraces', '{', '}');
  registerRemoveCommand('bracketCommands.removeAngleBrackets', '<', '>');
  registerRemoveCommand('bracketCommands.removeNearestAny', null, null);

  // Command to add an arbitrary bracket pair selected by the user. This shows a
  // quick pick populated with configured pairs plus a custom option. If the
  // user selects a predefined pair, that pair is used. If the custom option
  // is chosen, prompt the user to type in exactly two characters to define
  // the bracket pair. Each selection is then wrapped with the chosen
  // characters using the existing wrapWith helper.
  const addAnyDisposable = vscode.commands.registerTextEditorCommand(
    'bracketCommands.addAny',
    async (editor, edit) => {
      const configured = getConfiguredPairs();
      // Build quick pick items from configured pairs and a custom option
      const items = configured.slice();
      items.push('Custom…');
      const choice = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select a bracket pair or choose Custom…',
      });
      if (!choice) {
        return;
      }
      let openChar: string;
      let closeChar: string;
      if (choice === 'Custom…') {
        const input = await vscode.window.showInputBox({
          prompt: 'Enter a custom bracket pair (exactly two characters)',
        });
        if (!input || input.length !== 2) {
          vscode.window.showErrorMessage(
            'Custom bracket pairs must be exactly two characters.'
          );
          return;
        }
        openChar = input[0];
        closeChar = input[1];
      } else {
        openChar = choice[0];
        closeChar = choice[1];
      }
      editor.selections.forEach(sel => {
        wrapWith(editor, edit, openChar, closeChar, sel);
      });
    }
  );
  context.subscriptions.push(addAnyDisposable);
}

// eslint-disable-next-line @typescript-eslint/no-empty-function
export function deactivate() {}