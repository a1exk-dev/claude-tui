# Prototype: the shared frame of the Sidebar

Throwaway code for [What does the shared frame of the Sidebar look like?](https://github.com/a1exk-dev/claude-tui/issues/510). The answer is in the comment that closed that issue.

`prototype.patch` replaces the Sidebar of ctui with 3 variants of the frame. The section bodies and the git counts hold sample data. The patch also adds an `html` step to the live-check harness, which made the images.

Run these commands in the root of this branch, in a terminal of 144 columns or more:

```bash
git apply prototypes/sidebar-frame/prototype.patch
claude --plugin-dir ./ctui
```

The 3 bottom rows of the Sidebar change the variant, the states and the row background.

`index.html` shows the images: 42 columns with `inherit` and 53 columns with Everforest, beside the OpenCode render. The human selected variant A with 3 changes. Each row with a click gets the strong background, the footer keeps the Theme name, and the header stays fixed.
