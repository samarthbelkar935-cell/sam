/*
 * Raycast "Launcher feature demonstration" section — exact vanilla JS runtime
 * Matches src/sections/launcher-feature/App.jsx layout, timing, assets & motion.
 */
(() => {
  "use strict";
  const mount = document.getElementById("launcher-demo-mount");
  if (!mount) return;

  const A = "https://assets.21st.dev/42nd/studio/8e35d66a38ff7423d76fb249edd8c8c0a4217e67a5dda3a8d8d34eb93cccdcd8/assets/";
  const titles = ["Clipboard History", "AI", "Emoji Picker", "Calculator", "Window Management"];
  const descriptions = [
    ["Remember Everything.", "Stop playing Clipboard ping pong - with Clipboard History you’ll never forget anything."],
    ["Be Curious.", "Have a question? Why google it when you can just ask AI without leaving your keyboard?"],
    ["Express Yourself.", "Search for emojis and symbols and paste them into any context."],
    ["Calculate Anything.", "Convert currencies or units, calculate time differences and much more - all in natural language."],
    ["Tidy Up.", "Resize and reorganize your focused window without touching your mouse."],
  ];
  const durations = [13650, 6000, 6160, 4630, 5850];
  const clipboardRows = [
    ["Image (1200 × 1000)", 1],
    ["#FF6363", "#FF6363"],
    ["#59D499", "#59D499"],
    ["#56C2FF", "#56C2FF"],
    ["#FFC531", "#FFC531"],
    ["https://raycast.com", "◈"],
    ["https://github.com/raycast/extensions", "◉"],
    ["The first Macintosh computer was introduced", "♧"],
    ["hello@raycast.com", "♧"],
    ["Two Mangos (640 × 427)", 2],
    ["magic.png (640 × 360)", 3],
    ["Image (842 × 420)", 4],
  ];
  const smiles = "😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 🫠 😉 😊 😇 🥰 😍 🤩 😘 😗 ☺️ 😚 😙 🥲 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🫢".split(" ");
  const emojiResults = ["☝️", "👆", "🫵", "👈", "👉", "☝️", "👇", "💯", "😞", "🔯", "✴️", "🔺", "🔻", "‧", "←", "↑", "→", "↓", "⇅", "⇆", "▲", "△", "▵", "▷", "▸", "▹", "▴", "►", "▻", "▼", "▽", "▾", "▿", "◁", "◂", "◃", "◄", "◅"];
  const commands = [
    ["Store", "Raycast", 6],
    ["Clipboard History", "Raycast", 5],
    ["Search Files", "Raycast", 7],
    ["My Schedule", "Calendar", 8],
    ["Define Word", "Dictionary", 9],
    ["Calculator History", "Calculator", 10],
  ];
  const noteApps = [
    "Obsidian - Local folder-based Markdown knowledge base.",
    "Notion - Hybrid workspace with Markdown support.",
    "Typora - Minimal editor with live Markdown preview.",
    "Bear - Markdown writing app for Mac and iOS.",
    "Joplin - Open-source, notebook-organized Markdown notes.",
    "Zettlr - Markdown editor for researchers with citation support.",
    "Boost Note - Developer-focused Markdown editor with code highlighting.",
    "iA Writer - Focused writing app with Markdown, available on multiple platforms.",
  ];
  const windowNames = ["Left Half", "Right Half", "Almost Maximize", "iOS Development", "Last Third", "Last Two Thirds", "Toggle Full Screen", "Top Right Quarter", "Top Left Quarter", "Bottom Half"];

  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const typed = (text, t, start = 0, speed = 62) => text.slice(0, Math.max(0, Math.floor((t - start) / speed)));
  const iconHtml = (index) => `<span class="icon" style="mask-image:url(${A}icon-${index + 2}.svg);-webkit-mask-image:url(${A}icon-${index + 2}.svg)"></span>`;
  const rowHtml = (icon, main, secondary = "", accessory = "", selected = false, pressed = false) =>
    `<div class="row ${selected ? "selected " : ""}${pressed ? "pressed" : ""}"><span class="row-icon">${icon}</span><div class="row-main"><span class="primary">${esc(main)}</span>${secondary ? `<span class="secondary">${esc(secondary)}</span>` : ""}</div>${accessory ? `<span class="secondary">${esc(accessory)}</span>` : ""}</div>`;
  const searchbarHtml = ({ back = false, placeholder = "", text = "", filter = "", dropdown = false, hoverType = "", ask = false }) =>
    `<div class="searchbar">${back ? '<span class="back">←</span>' : ""}<div class="search-text">${text ? esc(text) : `<span class="placeholder">${esc(placeholder)}</span>`}<span class="caret ${!text ? "at-start" : ""}"></span></div>${
      filter
        ? `<div class="filter">${esc(filter)}<span>⌄</span>${
            dropdown
              ? `<div class="dropdown"><div class="filter-search">Search...</div>${["All Types", "Text Only", "Images Only", "Files Only", "Links Only", "Colors Only"]
                  .map((x) => `<div class="dropdown-item ${x === hoverType ? "selected" : ""}">${x}</div>`)
                  .join("")}</div>`
              : ""
          }</div>`
        : ""
    }${ask ? '<div class="ask">Ask AI <kbd>Tab</kbd></div>' : ""}</div>`;
  const footerHtml = ({ name = "", icon = "", copy = false, panel = false, pressed = false } = {}) =>
    `<div class="footer"><span class="command-name">${icon || '<span class="raymark">▧</span>'}${esc(name)}</span><div class="footer-actions"><span class="action">${
      copy ? "Copy to Clipboard" : "Open Command"
    }<kbd>↵</kbd></span><i class="divider"></i><span class="action muted ${panel ? "selected" : ""}">Actions <kbd>⌘</kbd><kbd>K</kbd></span></div>${
      panel
        ? `<div class="action-panel"><div class="panel-row selected ${pressed ? "pressed" : ""}">♧ <span>Copy to Clipboard</span><kbd>↵</kbd></div>${["Share...", "Open With...", "Quick Look", "Pin Entry"]
            .map((x, i) => `<div class="panel-row"> ${["↥", "↥", "◉", "♧"][i]} <span>${x}</span><kbd>⌘</kbd><kbd>${["E", "O", "Y", "P"][i]}</kbd></div>`)
            .join("")}<div class="panel-search">Search for actions...</div></div>`
        : ""
    }</div>`;

  const starsHtml = () =>
    `<div class="stars">${["top", "right", "bottom", "left"]
      .map(
        (side, s) =>
          `<div class="star-side ${side}">${Array.from({ length: [33, 18, 22, 18][s] }, (_, i) => {
            const top = (i * 37.371 + s * 13.7) % 100;
            const left = (i * 61.19 + s * 19.5) % 100;
            const op = 0.1 + (i % 7) * 0.045;
            const dur = 3 + (i % 6) * 0.6;
            return `<i class="${i % 5 === 0 ? "twinkle" : ""}" style="top:${top}%;left:${left}%;opacity:${op};animation-delay:-${i * 0.47}s;animation-duration:${dur}s"></i>`;
          }).join("")}</div>`
      )
      .join("")}</div>`;

  const commandRowsHtml = (all = false) =>
    (all ? commands : commands.slice(2)).map(([n, sec, img]) => rowHtml(`<img src="${A}asset-${img}.png" alt=""/>`, n, sec, "Command")).join("");

  function renderDemo(index, t) {
    if (index === 0) {
      const filtered = t >= 3550;
      const query = t < 4550 ? "" : t < 6062 ? typed("magic", t, 4550) : "magic" + typed(" at your fingertips", t, 6062);
      const rows = filtered ? (query.length > 5 ? [11] : query ? [10, 11] : [0, 9, 10, 11]) : clipboardRows.map((_, i) => i);
      const chosen = filtered ? (query.length > 5 ? 11 : query ? 10 : 0) : 1;
      const panel = t > 8250;
      const meta = filtered
        ? [
            ["Application", query.length > 5 ? "Figma" : query ? "Google Chrome" : "Finder"],
            ["Content Type", "Image"],
            ["Dimensions", query.length > 5 ? "842 × 420" : query ? "640 × 360" : "842 × 420"],
            ["Image Size", query.length > 5 ? "626.55 KB" : query ? "30.03 KB" : "626.55 KB"],
            ["Copied", "Today, 13:35:07"],
          ]
        : [
            ["Application", "VS Code"],
            ["Content Type", "Color"],
            ["Copied", "Today, 13:35:07"],
          ];
      return `<div class="ray-window">${searchbarHtml({
        back: true,
        placeholder: "Type to filter entries...",
        text: query,
        filter: filtered ? "Images Only" : "All Types",
        dropdown: t >= 2000 && t < 3550,
        hoverType: t < 2400 ? "All Types" : t < 2700 ? "Text Only" : "Images Only",
      })}<div class="clipboard-content"><div class="clip-list"><div class="section-label">Today</div>${rows
        .map((i) => {
          const ic = clipboardRows[i][1];
          const icon = typeof ic === "number" ? `<img src="${A}asset-${ic}.png" alt=""/>` : ic.startsWith("#") ? `<i class="color-dot" style="background:${ic}"></i>` : `<img src="${A}clip-${i}.svg" alt=""/>`;
          return rowHtml(icon, clipboardRows[i][0], "", "", i === chosen);
        })
        .join("")}</div><div class="clip-preview">${
        filtered
          ? `<img class="clip-image" src="${A}large-${query.length > 5 ? 4 : query ? 3 : 1}.png" alt=""/>`
          : '<div class="color-preview"><i></i><span>#FF6363</span></div>'
      }</div><div class="details"><div class="section-label">Information</div><table><tbody>${meta
        .map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`)
        .join("")}</tbody></table></div></div>${footerHtml({
        name: "Clipboard History",
        icon: `<img src="${A}asset-5.png" alt=""/>`,
        copy: true,
        panel,
        pressed: t > 9250 && t < 9400,
      })}</div>${t > 10150 && t < 12650 ? `<div class="toast">${iconHtml(0)}Copied image to clipboard</div>` : ""}`;
    }
    if (index === 1) {
      const query = "which note taking" + typed(" apps support markdown?", t);
      const answer = t > 1900;
      return `<div class="ray-window">${searchbarHtml({ text: query })}${
        answer
          ? `<div class="ai-response"><div class="ai-question">${esc(query)}</div><p>${esc(typed("Several note-taking apps support Markdown for formatting text. Here are some popular ones:", t, 1900, 16))}</p>${
              t > 3400 ? `<ol>${noteApps.slice(0, Math.floor((t - 3400) / 50)).map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""
            }${t > 3900 ? '<div class="references">References <span>1 Notion</span><span>2 Obsidian</span><span>+10 more</span></div>' : ""}</div>`
          : "<div></div>"
      }</div>`;
    }
    if (index === 2) {
      const query = typed("point", t, 1500);
      const selected = t > 3060 ? 2 : t > 2810 ? 1 : 0;
      return `<div class="ray-window">${searchbarHtml({ back: true, placeholder: "Search Emoji & Symbols...", text: query })}<div class="emoji-content">${
        !query
          ? `<div class="section-label">Pinned</div><div class="emoji-grid">${["❤️", "👋", "👍", "🚀", "🎉", "🙏"]
              .map((x, i) => `<div class="emoji ${i === 0 ? "emoji-selected" : ""}">${x}</div>`)
              .join("")}</div>`
          : ""
      }<div class="section-label">${query ? "Results" : "Smileys & People"}</div><div class="emoji-grid">${(query ? emojiResults : smiles)
        .map((x, i) => `<div class="emoji ${query && i === selected ? "emoji-selected" : ""}">${x}</div>`)
        .join("")}</div></div>${footerHtml({ name: "Search Emoji & Symbols", icon: '<span class="emoji-command">☻</span>', copy: true })}</div>${
        t > 3660 && t < 5660 ? `<div class="toast">${iconHtml(0)}Copied emoji to clipboard</div>` : ""
      }`;
    }
    if (index === 3) {
      const query = typed("12pm here in london", t, 2000);
      return `<div class="ray-window">${searchbarHtml({ placeholder: "Search for apps and commands...", text: query, ask: true })}<div class="standard-content">${
        !query
          ? `<div class="section-label">Suggestions</div>${commands
              .slice(0, 5)
              .map(([n, sec, img], i) => rowHtml(`<img src="${A}asset-${img}.png" alt=""/>`, n, sec, "Command", i === 0))
              .join("")}<div class="section-label">Commands</div>${commandRowsHtml(true)}`
          : ""
      }<div class="section-label">Calculator</div><div class="calculator"><div>${esc(query)}<small>${query.startsWith("12pm") ? "12:00 PM" : ""}</small></div><span>→</span><div style="visibility:${
        query.length === 18 ? "visible" : "hidden"
      }">17:00<small>London, GMT</small></div></div><div class="section-label">Use "${esc(query)}" with... ⚙</div>${commandRowsHtml(false)}${rowHtml(
        `<img src="${A}asset-11.png" alt=""/>`,
        "Search Google",
        "Google Chrome",
        "Quicklink"
      )}${rowHtml(`<img src="${A}asset-12.png" alt=""/>`, "Search DuckDuckGo", "Google Chrome", "Quicklink")}</div>${footerHtml()}</div>`;
    }
    const focus = t < 2300 ? 0 : t < 3350 ? 1 : t < 4400 ? 2 : 3;
    const phase = t < 1650 ? -1 : t < 2700 ? 0 : t < 3750 ? 1 : t < 4800 ? 2 : 3;
    const windows =
      phase < 0
        ? [{ width: "100%", height: "100%" }]
        : phase === 0
          ? [{ width: "50%", height: "100%" }]
          : phase === 1
            ? [{ width: "50%", height: "100%", left: "50%" }]
            : phase === 2
              ? [{ width: "90%", height: "90%", left: "5%", top: "5%" }]
              : [
                  { width: "50%", height: "100%" },
                  { width: "50%", height: "50%", left: "50%" },
                  { width: "50%", height: "50%", left: "50%", top: "50%" },
                ];
    return `<div class="managed-windows">${windows
      .map(
        (s) =>
          `<div class="managed" style="width:${s.width};height:${s.height};${s.left ? `left:${s.left};` : ""}${s.top ? `top:${s.top};` : ""}"><div class="traffic"><i></i><i></i><i></i></div></div>`
      )
      .join("")}</div><div class="ray-window">${searchbarHtml({ text: "window management" })}<div class="standard-content"><div class="section-label">Results</div>${windowNames
      .map((x, i) =>
        rowHtml(
          `<span class="window-icon">${[3, 4, 5, 6].includes(i) ? `<img src="${A}win-${i}.svg" alt=""/>` : i === 2 ? "⤢" : `<i class="window-pane pane-${i}"></i>`}</span>`,
          x,
          "Window Management",
          "",
          focus === i
        )
      )
      .join("")}</div>${footerHtml()}</div>`;
  }

  mount.innerHTML = `<div class="launcher-feature-root"><main class="launcher-section"><div class="launcher-content"><header><h2>Take shortcuts, not detours.</h2><p>One interface, everything you need.</p></header><div class="backdrop-wrapper"><div class="backdrop"></div>${starsHtml()}<div class="frame-outer"><div class="frame-inner"><img class="wallpaper" src="${A}asset-0.png" alt=""/><div class="menu-bar"><img src="${A}icon-0.svg" alt=""/><img src="${A}icon-1.svg" alt=""/></div><div class="reel"><div class="track">${titles
    .map((x, i) => `<div class="slide" data-slide="${i}"><div class="demo" data-demo="${i}"></div></div>`)
    .join("")}</div></div><div class="scroll-blocker"></div><nav class="dock" aria-label="Launcher features"><div class="tooltip"></div>${titles
    .map((x, i) => `<button type="button" data-idx="${i}" aria-label="${x}" aria-pressed="${i === 0}">${iconHtml(i)}</button>`)
    .join("")}</nav></div></div></div><p class="caption"><span></span> <em style="font-style:normal"></em></p></div></main></div>`;

  const section = mount.querySelector(".launcher-section");
  const track = mount.querySelector(".track");
  const tooltip = mount.querySelector(".tooltip");
  const capStrong = mount.querySelector(".caption span");
  const capBody = mount.querySelector(".caption em");
  const dockBtns = Array.from(mount.querySelectorAll(".dock button"));
  const demos = Array.from(mount.querySelectorAll("[data-demo]"));

  let active = 0;
  let times = [0, 0, 0, 0, 0];
  let started = performance.now();
  let visible = false;

  function syncChrome() {
    track.style.transform = `translateX(-${active * 20}%)`;
    tooltip.textContent = titles[active];
    tooltip.style.left = `${active * 62 + 6}px`;
    tooltip.style.transform = "translateX(calc(-50% + 27px))";
    capStrong.textContent = descriptions[active][0];
    capBody.textContent = descriptions[active][1];
    dockBtns.forEach((btn, i) => {
      btn.classList.toggle("active", i === active);
      btn.setAttribute("aria-pressed", i === active ? "true" : "false");
    });
  }

  function renderAll() {
    demos.forEach((el, i) => { el.innerHTML = renderDemo(i, times[i]); });
  }

  function select(i) {
    if (i === active) return;
    active = i;
    started = performance.now();
    times = times.map((v, k) => (k === i ? 0 : v));
    syncChrome();
    demos[active].innerHTML = renderDemo(active, 0);
  }

  dockBtns.forEach((btn) => btn.addEventListener("click", () => select(Number(btn.dataset.idx))));
  syncChrome();
  renderAll();

  const ob = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }, { threshold: 0.15 });
  ob.observe(section);
  let prev = performance.now();
  setInterval(() => {
    const now = performance.now();
    if (!visible) { started += now - prev; prev = now; return; }
    prev = now;
    const t = now - started;
    if (t >= durations[active]) {
      select((active + 1) % 5);
    } else {
      times[active] = t;
      demos[active].innerHTML = renderDemo(active, t);
    }
  }, 40);
})();
