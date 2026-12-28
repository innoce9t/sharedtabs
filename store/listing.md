# Chrome Web Store listing

Copy each block into the matching field of the developer dashboard.

## Store listing tab

**Name** (from the package): SharedTabs: AI Browser Automation for Agents

**Summary** (from the package): Let your AI agent click, type and fill in forms in Chrome, only in the tabs you share. Free, for Windows and Mac.

**Images:** `store/images/screenshot-1.png` to `screenshot-5.png`, in that order, and `promo-440x280.png` as the small promo tile and `marquee-1400x560.png` as the marquee (`node scripts/build-images.mjs`)

**Video:** the YouTube address of `dist/sharedtabs-video.mp4` (`node scripts/build-images.mjs video`)

**Official website:** ahsan.live (verify it in Google Search Console first) · **Homepage:** https://ahsan.live/sharedtabs/ · **Support:** https://github.com/innoce9t/sharedtabs/issues

**Publisher name** (Account page): Ahsan Nawazish · **Contact email:** hello@ahsan.live

**Category:** Developer Tools

**Language:** English

**Detailed description:**

```
Your AI agent can now use your browser, but only the tabs you share.

Share a tab, tell your agent what you need, and watch it read, click, type and fill in forms for you. It works in the Chrome you already use, on the sites you're already signed in to. Every other tab stays private.

Free and open source. For Windows and Mac.

✨ THINGS TO ASK YOUR AGENT
• "Fill in this application with the details I gave you, and stop before you submit."
• "Read this long page and give me the five points that matter."
• "Compare the products in my shared tabs and put them in a table."
• "Test the sign-up form on my website and tell me what breaks."
• "Check the console on this page and find out why the button does nothing."
• "Record the steps as a GIF so I can show my team."

🔒 YOU STAY IN CONTROL
• Only shared tabs: agents see the tabs you share and the ones they open, nothing else
• Only your sites: allow a short list, allow all, or allow none
• Always visible: each agent gets its own coloured pointer with its name, a border shows when a tab is in use, and the side panel lists what each agent did
• Take over when you like: click the page to pause the agents there, do your part, then choose which ones carry on
• Stop at any time: one click halts everything
• Sensitive sites: many banks and password managers are blocked from the start, and you can add more
• Sensitive fields: password, card and one-time code fields are not read or typed in (best effort, based on how a page marks its fields)
• Uploads are off until you choose which folders agents may use

🤝 WORKS WITH THE AGENT YOU ALREADY USE
Setup can connect Claude Code, Claude Desktop, Codex, Gemini CLI, Cursor, VS Code, Windsurf, LM Studio, Goose and Hermes. Local models such as Ollama work through those agents. Other agents that run on your computer and support MCP (Model Context Protocol) can be added by hand.

🚀 GET STARTED
1. Add SharedTabs to Chrome
2. Install the free bridge app with one line, from ahsan.live/sharedtabs
3. Choose which sites agents may use
4. Restart your agent, open a page and click "Share this tab"
5. Ask: "List my shared tabs and summarise the page."

🛡️ YOUR DATA
No account, no ads, no analytics. Pages go straight from Chrome to the agent on your own computer, and we receive nothing. Your agent may send what it reads to its AI provider, under that provider's terms.

💻 WHAT YOU NEED
• Windows 10 or 11, or macOS
• Node.js 20 or newer (free, from nodejs.org)
• An AI agent on your computer that supports MCP

ℹ️ GOOD TO KNOW
• Chrome shows a "started debugging this browser" banner while an agent clicks, types or takes screenshots. This is normal.
• AI agents make mistakes, and web pages can try to mislead them. Watch them with anything important.
• Some websites restrict automated use, so check their terms.

💬 HELP AND FEEDBACK
Questions or ideas: hello@ahsan.live
Source code: github.com/innoce9t/sharedtabs

SharedTabs is an independent project. It is not made or endorsed by Google or by the makers of any AI agent.
```

## Privacy tab

**Single purpose:**

```
SharedTabs lets AI agent software running on the user's own computer view and operate the Chrome tabs the user has shared with it, on sites the user has allowed.
```

**Permission justifications:**

| Permission | Justification |
|---|---|
| `tabs` | To list the shared tabs with their titles and addresses, open and navigate tabs for the agent, and check each tab's address against the user's allowed and blocked sites before every action. |
| `tabGroups` | The SharedTabs tab group is how the user sees and controls which tabs are shared. Moving a tab out of the group stops sharing it. |
| `scripting` | To read the page outline and text, locate elements, check that a field is not a password or payment field, and place files the user allowed into a page's upload field. |
| `webNavigation` | To identify embedded frames and their addresses, so frames on sites the user has not allowed are neither read nor clicked. |
| `debugger` | To send real mouse and keyboard input, take screenshots of background tabs, answer JavaScript dialogs, and read console messages and network request addresses. It attaches only to a shared tab on an allowed site, when an agent acts, and detaches after five idle minutes or when the user presses Stop. |
| `nativeMessaging` | To exchange requests and results with the SharedTabs bridge app on the same computer. This is the extension's only connection; it contacts no server. |
| `storage` | To keep the user's settings on this device: allowed and blocked sites, upload folders, and on/off choices. |
| `alarms` | To reconnect to the bridge app and detach the debugger from idle tabs. |
| `sidePanel` | To show current activity, shared tabs, recording and Stop beside the page. |
| Host permissions (`http://*/*`, `https://*/*`) | The user decides which sites agents may use, so the sites cannot be known in advance. No site is allowed until the user chooses one, and every action checks that choice first. |

**Remote code:** No, I am not using remote code.

**Data usage.** Tick these, because agents can read them from pages the user shares:

- [x] Personally identifiable information
- [x] Health information
- [x] Financial and payment information
- [x] Authentication information
- [x] Personal communications
- [x] Location
- [x] Web history
- [x] User activity
- [x] Website content

The developer receives none of it. The dashboard asks what the extension *handles*, so a full declaration is the safe answer, and it must match the privacy policy.

**Certifications:** all three apply:

- [x] I do not sell or transfer user data to third parties, outside of the approved use cases
- [x] I do not use or transfer user data for purposes unrelated to the item's single purpose
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://ahsan.live/sharedtabs/privacy/ (text from `store/privacy-policy.md`)

## Distribution tab

- Visibility: **Unlisted** for the first version (only people with the link can install it), then Public once it has been used for a while
- Regions: all, or those you can support

## Test instructions for reviewers

Up to 500 characters.

```
No login. Windows or macOS.
1. Install Node.js 20+. Install the bridge with the one-line command at ahsan.live/sharedtabs.
2. Install extension, choose "I agree, turn it on". Popup should say Connected.
3. Settings > Allow specific: add example.com and en.wikipedia.org, Save lists.
4. Open https://example.com, popup > Share this tab.
5. In a terminal in the bridge folder: node scripts/demo.mjs
debugger: sends real input and screenshots, only in shared tabs on allowed sites.
```
