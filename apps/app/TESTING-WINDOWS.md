# Try Voicela on Windows

Allow about five minutes. Use a test note and a small text file. You can leave Google disconnected.

## Install or update

1. If Voicela is already running, use the system tray icon and choose **Quit Voicela**. Closing the main window hides it.
2. Sign in to GitHub and open the [Windows desktop builds](https://github.com/KarmSorathiya378/voicela/actions/workflows/windows-desktop.yml). Select the latest successful run on `main` and download **Voicela-Windows-x64** under **Artifacts**.
3. Extract the ZIP. The installer is unsigned. To check it, open PowerShell in the extracted folder and run the following command. Compare the hash with the matching `.sha256` file before running the installer.

   ```powershell
   Get-FileHash .\Voicela_0.1.5_x64-setup.exe -Algorithm SHA256
   ```

4. Run the installer and open Voicela. In guided setup, choose English and enable **Notes** and **File search**. On an existing installation, use **Apps → Permissions** to check both switches.

## Try the panel

| Try this | What to look for |
| --- | --- |
| Select **Agent**. Press **Ctrl+Shift+Space** or click **Voice panel**. | The panel opens at the top center. The request box is ready for typing. |
| Type `Create note Trip: Pack my camera` without pressing Enter. Click **Agent** in the panel header twice. | The panel shrinks, then reopens in the same position. Your text is still there. |
| Press Enter. Click the pencil, change the note text to `Pack my camera and charger` and choose **Save changes**. | The card shows the edited text. The original request stays above it. The request box stays out of the way during review. |
| Click **Run plan**, check the exact text, and choose **Approve**. Hide the panel with **Esc** and open **History**. | The saved Trip note contains the edited text. |
| Reopen the panel. Type `Create note Skip: Do not save`, press Enter, select **Run plan**, then **Cancel**. | No second note is saved. An activity record may appear if you enabled history. |
| In Documents, save a file named `voicela-checklist.txt`. In the panel type `Find voicela-checklist.txt`, press Enter, and choose **Run plan**. | The card lists its size and date. Select the row to see the full path. **Partial results** means the scan reached a limit. |
| Type `Draft message to Maya saying I will be there at five` and press Enter. Use **Copy message** and paste in Notepad. | Only the message text is copied. This preview sends nothing. Choose **Cancel** to finish. |

## Check your microphone

1. Hide the panel. Open **Settings → Voice**, select your microphone, and click **Test microphone**. Speak for a few seconds. The input meter should move.
2. Open **Dictation**. Hold **Ctrl+Space**, wait for **Listening**, say “I packed my camera and charger,” and release. Your words should appear in the editable draft.
3. Open **Agent**. Hold **Ctrl+Space**, say “Find my camera checklist,” then release. Voice commands start on release. Typed commands wait for **Run plan**. A scan may return no matches.
4. If you try continuous listening, say “pause listening” or use **Pause** in the workspace. Check that the Windows microphone indicator clears when no other app is recording.

If the meter stays flat, check the input device and Windows microphone permissions for desktop apps. If **Ctrl+Space** is taken, use **Hold to speak**. To change the panel shortcut, open **Settings → Desktop**. Windows animation and transparency settings affect how the panel looks.
