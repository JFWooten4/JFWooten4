"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {execFileSync} = require("node:child_process");
const {repository, validate, makePatch, proposedCommitMessage} = require("../../api/_search-editor");
const {loadRedirects} = require("../../api/_redirects");

function receive(root, envelope, apply = false) {
  const git = (args, input) => execFileSync("git", args, {cwd: root, input, encoding: "utf8"});
  if (git(["rev-parse", "--show-prefix"]).trim() !== "" ||
      git(["branch", "--show-current"]).trim() !== "main" ||
      !/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)JFWooten4\/JFWooten4(?:\.git)?$/i.test(git(["remote", "get-url", "origin"]).trim())) {
    throw Error("Open the Wooten Link checkout at its root on main.");
  }
  if (git(["status", "--porcelain", "--untracked-files=all", "--", "redirects/"]).trim()) {
    throw Error("Commit or discard existing registry changes first.");
  }
  if (typeof envelope !== "string" || Buffer.byteLength(envelope) > 24000) throw Error("Invalid handoff size.");
  const data = JSON.parse(envelope);
  if (data?.version !== 3 || data.repository !== repository || data.branch !== "main") throw Error("Invalid redirect handoff.");
  const entry = validate(data.input);
  if (Object.hasOwn(loadRedirects(root), entry.key)) throw Error("Shortlink already exists.");
  const source = fs.readFileSync(path.join(root, entry.path), "utf8");
  const hash = createHash("sha256").update(source).digest("hex");
  const patch = makePatch(source, data.input).patch;
  if (data.hash !== hash || data.patch !== patch) throw Error("Registry changed or patch does not match. Download a fresh redirect.");
  git(["apply", "--check", "-"], patch);
  if (apply) git(["apply", "-"], patch);
  return {patch, commitMessage: proposedCommitMessage(data.input)};
}

if (require.main === module) {
  try {
    const [file, flag, ...extra] = process.argv.slice(2);
    if (!file || (flag !== undefined && flag !== "--apply") || extra.length) {
      throw Error("Usage: node .github/patch-receiver/receive.js <handoff.json> [--apply]");
    }
    if (fs.statSync(file).size > 24000) throw Error("Invalid handoff size.");
    const result = receive(process.cwd(), fs.readFileSync(file, "utf8"), flag === "--apply");
    console.log(result.patch + "\nProposed commit message:\n" + result.commitMessage);
    console.log(flag === "--apply" ? "\nApplied without staging. Review with git diff." : "\nChecked only. Run again with --apply to edit the working tree.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {receive};
