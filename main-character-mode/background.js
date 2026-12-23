// Opens the practice room, and relays shortcuts pressed in one frame of a call
// tab (Zoom nests its client in an iframe) to the frame that owns the camera.
const openPractice = () => chrome.tabs.create({ url: chrome.runtime.getURL('practice/practice.html') });

chrome.action.onClicked.addListener(openPractice);
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === 'install') openPractice(); });

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === 'mcm-open-practice') openPractice();
  if (msg?.type === 'mcm-relay' && sender.tab) {
    chrome.tabs.sendMessage(sender.tab.id, { type: 'mcm-cmd', cmd: msg.cmd }).catch(() => {});
  }
});
