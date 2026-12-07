// textField.js — keep flight hotkeys from eating what is typed into a field.
// The window keydown handlers preventDefault() letters like W, A or I, which
// would otherwise never reach a URL box. Escape still passes through; keyup is
// left alone so a key held while focusing cannot stick.
export function isolateTyping(input) {
  input?.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") e.stopPropagation();
  });
}
