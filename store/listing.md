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

**Detailed description** (the store rejected the 0.9.5 text as keyword spam: name at most five products, and use any keyword fewer than five times):

```
Let your AI agent use your browser, but only the tabs you share.

Share a tab, say what you need, and watch it read, click, type and fill in forms for you. It works on the sites you're already signed in to, and everything you haven't shared stays private.

Free and open source, for Windows and Mac.

THINGS TO ASK
• "Fill in this application with the details I gave you, and stop before you submit."
• "Read this long page and give me the five points that matter."
• "Compare these products and put them in a table."
• "Try the sign-up form on my website and tell me what breaks."

YOU STAY IN CONTROL
• Nothing is shared until you share it, and you choose which sites are allowed
• A coloured pointer and a small bar show who is working and what is happening
• Click anywhere to take over, do your part, then press Done to hand it back
• Stop halts everything at once
• Many banks and password managers are blocked from the start
• Password, card and one-time code fields are not read or typed in (best effort, based on how a page marks its fields)
• Uploads are off until you choose which folders may be used

GET STARTED
1. Add SharedTabs to Chrome
2. Install the free bridge with one line, from ahsan.live/sharedtabs
3. Choose which sites are allowed
4. Open a page and click "Share this tab"
5. Ask: "Summarise what I shared."

WHAT YOU NEED
• Windows 10 or 11, or macOS
• Node.js 20 or newer (free, from nodejs.org)
• An app on your computer that supports MCP (Model Context Protocol). The website lists the ones that setup can connect for you.

YOUR DATA
No account, no ads, no analytics. Page content goes straight to the app on your own computer, and we receive nothing. That app may send it on to its AI provider, under that provider's terms.

GOOD TO KNOW
• Chrome shows a "started debugging this browser" banner during clicks, typing and screenshots. This is normal.
• AI makes mistakes, and web pages can try to mislead it. Watch it with anything important.
• Some websites restrict automated use, so check their terms.

HELP
Questions or ideas: hello@ahsan.live
Source code: github.com/innoce9t/sharedtabs

SharedTabs is an independent project, not made or endorsed by Google or by the maker of any app it works with.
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
