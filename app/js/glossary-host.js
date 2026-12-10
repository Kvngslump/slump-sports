/* Phone Help & Glossary: the desktop's glossary module (js/desktop/glossary.js, unchanged) in a phone screen. */
"use strict";
(function () {
  function render() { return `<div class="dk gl-phone">${S.renderGlossary()}</div>`; }
  function bind() {
    const i = document.getElementById("glossary-input");
    if (i) i.addEventListener("input", () => { S.glossaryQuery = i.value; S.render(); });
  }
  if (window.Views) Views.screens.glossary = { noFeed: true, title: "Help & Glossary", icon: "📖", sub: "What every term and number means (pick score, guard, Quick proj, Scouting…)", render, bind };
})();
