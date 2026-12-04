# Wooten Link patch receiver

Reference Lookup sends a one-line redirect patch to the Wooten Link web editor. The receiver checks the patch against the editor's registry and asks for approval before saving the change to the editor's working tree. Commit and push from Source Control when ready.

## Install the receiver in the web editor

Open the [Wooten Link repository in GitHub.dev](https://github.dev/JFWooten4/JFWooten4). GitHub.dev may redirect to VS Code for the Web. Install **Wooten Link Patch Receiver** from the Extensions view if it is published. For a branch build, run **Developer: Install Extension from Location…** in the web editor's Command Palette and enter the URL of the receiver directory. For the `misty-fly` branch, use:

```text
https://raw.githubusercontent.com/JFWooten4/JFWooten4/misty-fly/patch-receiver
```

The URL serves the pushed revision. Use a revision containing receiver version 0.0.4 or newer, or serve the directory from a trusted HTTPS development server when testing local edits. Reload the editor after installing.

## Send and review a redirect

1. In Reference Lookup, open the plus dialog, fill in the redirect, and choose **Continue to GitHub.dev**.
2. Choose **Enable automatic handoff** on first use and allow clipboard access if prompted. The receiver checks for a redirect when you open or return to this repository. If the review does not appear, run **Wooten Link: Receive Redirect** in the Command Palette to retry the current handoff. Send again from Reference Lookup if the handoff expired or the clipboard changed.
3. Confirm the editor is on `main`, review the mapping and proposed commit message, and choose **Apply patch**. The receiver verifies the repository and exact registry contents. Check the branch in the editor before committing.
4. Review the saved change in Source Control. The receiver fills an empty matching Git commit box when available. In GitHub Repositories, paste the suggested message from the clipboard or use **Copy commit message** in the notification. Commit natively in the editor.

To change automatic clipboard access, run **Wooten Link: Configure Automatic Handoff**. For a paired handoff, start with **Wooten Link: New Redirect (Pair Editor)**. Handoffs expire after 15 minutes.

The browser entry point is self-contained and mirrors the generator in `patch-core.js`. See the [VS Code web extension testing guide](https://code.visualstudio.com/api/extension-guides/web-extensions#test-your-web-extension) for testing and packaging options.
