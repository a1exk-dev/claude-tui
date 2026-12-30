# Prototype: the Todo section of the Sidebar

Throwaway code for [What does Todo look like?](https://github.com/a1exk-dev/claude-tui/issues/512). The answer is in the comment that closed that issue.

`prototype.patch` puts 3 variants of Todo in the frame that [the frame prototype](https://github.com/a1exk-dev/claude-tui/tree/prototype/sidebar-frame/prototypes/sidebar-frame) decided. All sections hold sample data. The patch also adds an `html` step to the live-check harness, which made the images.

Run these commands in the root of this branch, in a terminal of 144 columns or more:

```bash
git apply prototypes/todo-look/prototype.patch
claude --plugin-dir ./ctui
```

The 3 bottom rows of the Sidebar change the variant, the state and the text of an item.

`index.html` shows the images. The human selected variant B, with the name of the item and a click on the full body.
