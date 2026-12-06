---
title: Troubleshooting
description: Fix common Voicemeeter installation and connection problems.
---

## The DLL could not be located or loaded

Run the script on Windows with Voicemeeter, Banana, or Potato installed through the official installer. The connector uses the Windows
registry to find the installation directory. If you copied the application from another machine, install it with the installer so Windows
registers it. [Official Voicemeeter downloads](../voicemeeter/#download-voicemeeter)

## The connector cannot connect

Open Voicemeeter, wait for the mixer to finish loading, then rerun the quickstart. Call and await `Voicemeeter.init()` before calling
`connect()`. If Voicemeeter is open and the error persists, include the exact error, Windows version, Node.js version, and Voicemeeter
edition when reporting it. [GitHub issues](https://github.com/ChewbaccaCookie/voicemeeter-connector/issues)

## Node.js rejects the import

Use the `.mjs` extension for the quickstart. For a CommonJS project, use the CommonJS tab on the [examples page](../examples/).
