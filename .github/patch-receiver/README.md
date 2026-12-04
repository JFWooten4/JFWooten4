# Wooten Link local patch receiver

Use Reference Lookup to download a redirect handoff. The website reads public main-branch registries and produces a one-line patch; it never obtains GitHub credentials or writes to the repository.

From the root of an up-to-date local Wooten Link checkout on `main`, with Node.js and Git installed:

```sh
node .github/patch-receiver/receive.js ~/Downloads/wooten-redirect.json
node .github/patch-receiver/receive.js ~/Downloads/wooten-redirect.json --apply
git diff -- redirects/
```

The first command checks and prints the patch and proposed commit message without writing. Run the second only after review; it rechecks the repository, branch, clean registries, duplicate keys, exact source hash, and regenerated patch, then uses native Git to apply it without staging. If the registry changed, update your checkout and download a fresh handoff. The download is data, not executable code; no extension, pairing, browser permissions, or local server is required.

Use your normal Git client to stage, commit, and push under your own identity. The receiver never commits or pushes. Replace the example download path as appropriate for your platform.
