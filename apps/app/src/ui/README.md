# Desktop workspace

App.tsx owns navigation, permissions, speech and the intent engine. AppShell renders the sidebar and the main scroll area. Large screens show the full sidebar, medium windows use an icon rail, and narrow windows use bottom navigation.

Use the desktop package’s dev script for a browser preview. The default browser route opens Dashboard. Add `?setup` to preview the first launch. The Windows app checks the saved onboarding preference. The dashboard’s Open panel button mounts the panel inline only for the browser preview. Windows uses a separate transparent, always-on-top webview at `?panel`.

Both panel variants send actions to the workspace. Only the main window owns capture and plan execution. The native panel listens for targeted updates and passes approval IDs back to the workspace. Screen context is unmounted on exit. Text, Google and workflow editors stay mounted to preserve drafts.

Inter and Lucide ship locally. The alpine image was created for Voicela. Use the SVG in public to regenerate the Tauri icons.
