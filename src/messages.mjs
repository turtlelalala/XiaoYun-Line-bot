export const text = (s) => ({ type: "text", text: String(s).trim().slice(0, 4900) });
export const quick = (msg, options) => ({
  ...msg,
  quickReply: {
    items: options.map(([label, command]) => ({
      type: "action",
      action:
        typeof command === "object"
          ? { label, ...command }
          : { type: "message", label, text: command || label },
    })),
  },
});
export const button = (label, command, color) => ({
  type: "button",
  ...(color ? { style: "primary", color } : { style: "secondary" }),
  height: "sm",
  action: { type: "message", label, text: command || label },
});
export const line = (content, opts = {}) => ({
  type: "text",
  text: content,
  wrap: true,
  size: "sm",
  color: "#33453F",
  ...opts,
});
export function card(kicker, title, info, choices = [], url) {
  const footer = choices.map(([name, action]) => button(name, action));
  if (url)
    footer.push({
      type: "button",
      height: "sm",
      style: "link",
      color: "#23644D",
      action: { type: "uri", label: url[0], uri: url[1] },
    });
  return {
    type: "flex",
    altText: (title + "　" + info).slice(0, 380),
    contents: {
      type: "bubble",
      size: "kilo",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        backgroundColor: "#F4F6EB",
        paddingAll: "20px",
        contents: [
          line(kicker, { size: "xs", color: "#487361", weight: "bold" }),
          line(title, { size: "xl", weight: "bold", color: "#122C23" }),
          line(info),
        ],
      },
      ...(footer.length
        ? { footer: { type: "box", layout: "vertical", spacing: "sm", contents: footer } }
        : {}),
    },
  };
}
