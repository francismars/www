const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");

function loadContent(file, name) {
  const code = fs.readFileSync(path.join(root, file), "utf8");
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${code}\nthis.${name} = ${name};`, context);
  return context[name];
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function githubLinks(github) {
  const urls = Array.isArray(github) ? github : [github];
  return urls
    .filter((url) => url && url !== "#")
    .map(
      (url) =>
        `<a href="${escapeHtml(url)}" target="_blank" rel="noopener" aria-label="GitHub"><img src="images/github.svg?v=muted" alt=""></a>`
    )
    .join("");
}

function projectLinks(github) {
  const links = githubLinks(github);
  return links ? `<div class="project-links">${links}</div>` : "";
}

function cardHtml(item, { contribution = false, extra = false } = {}) {
  const github = Array.isArray(item.github) ? item.github[0] : item.github;
  const titleHref = item.website !== "#" ? item.website : github;
  const classes = ["project-card"];
  if (contribution) classes.push("contribution-card");
  if (extra) classes.push("is-extra");
  return `        <article class="${classes.join(" ")}">
          <span class="project-kicker">${escapeHtml(item.type)}</span>
          <div class="project-heading">
            <h3>${
              titleHref && titleHref !== "#"
                ? `<a href="${escapeHtml(titleHref)}" target="_blank" rel="noopener">${escapeHtml(item.name)}</a>`
                : escapeHtml(item.name)
            }</h3>
            ${projectLinks(item.github)}
          </div>
          <p>${escapeHtml(item.description)}</p>
        </article>`;
}

function videoHtml(video, extra = false) {
  const title = escapeHtml(video.title);
  const id = escapeHtml(video.embedId);
  return `        <article class="video-card${extra ? " is-extra" : ""}">
          <button class="video-facade" type="button" data-embed="${id}" data-title="${title}" aria-label="Play ${title}">
            <img src="https://i.ytimg.com/vi/${id}/maxresdefault.jpg" alt="">
            <span class="video-play" aria-hidden="true"></span>
          </button>
          <span class="project-kicker">${escapeHtml(video.event)}</span>
          <h3>${title}</h3>
          <p>${escapeHtml(video.description)}</p>
          <noscript><p><a href="https://www.youtube.com/watch?v=${id}">Watch on YouTube</a></p></noscript>
        </article>`;
}

function replaceSection(html, id, inner) {
  const pattern = new RegExp(
    `(<section class="section wrap" id="${id}">)([\\s\\S]*?)(</section>)`
  );
  if (!pattern.test(html)) {
    throw new Error(`Could not find section #${id}`);
  }
  return html.replace(pattern, `$1\n${inner}\n    $3`);
}

function replaceList(html, listId, inner) {
  const pattern = new RegExp(
    `(<!-- ${listId} -->)([\\s\\S]*?)(<!-- /${listId} -->)`
  );
  if (!pattern.test(html)) {
    throw new Error(`Could not find list #${listId}`);
  }
  return html.replace(pattern, `$1\n${inner}\n      $3`);
}

const about = loadContent("content/about.js", "aboutContent");
const projects = loadContent("content/projects.js", "projects");
const contributions = loadContent("content/contributions.js", "contributions");
const videos = loadContent("content/videos.js", "videos");

let html = fs.readFileSync(path.join(root, "index.html"), "utf8");

html = replaceSection(
  html,
  "about",
  `      <h2>${escapeHtml(about.title)}</h2>
      <p class="about-copy">${about.content}</p>`
);

html = replaceList(
  html,
  "projects-list",
  projects.map((project, index) => cardHtml(project, { extra: index >= 4 })).join("\n")
);

html = replaceList(
  html,
  "contributions-list",
  contributions
    .map((contribution, index) =>
      cardHtml(contribution, { contribution: true, extra: index >= 2 })
    )
    .join("\n")
);

html = replaceList(
  html,
  "videos-list",
  videos.map((video, index) => videoHtml(video, index >= 2)).join("\n")
);

fs.writeFileSync(path.join(root, "index.html"), html);
console.log(
  `Prerendered about, ${projects.length} projects, ${contributions.length} contributions, ${videos.length} talks.`
);
