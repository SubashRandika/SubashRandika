// Draws the README's "In numbers" cards from the GitHub API. No dependencies.
// Run by .github/workflows/stats-cards.yml.

import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const OUT_DIR = "assets/stats";
const MAX_LANGUAGES = 8;
const HIDDEN_LANGUAGES = ["apacheconf"];

const COLORS = {
  background: "#1a1f3a",
  title: "#22d3ee",
  text: "#e8e3da",
  icon: "#ff7a59",
};

const QUERY = `
  query ($login: String!, $after: String) {
    user(login: $login) {
      name
      login
      followers { totalCount }
      pullRequests { totalCount }
      issues { totalCount }
      repositoriesContributedTo(contributionTypes: [COMMIT, ISSUE, PULL_REQUEST, REPOSITORY]) { totalCount }
      contributionsCollection {
        totalCommitContributions
        totalPullRequestReviewContributions
      }
      repositories(first: 100, after: $after, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
        pageInfo { hasNextPage endCursor }
        nodes {
          stargazerCount
          languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
            edges { size node { name color } }
          }
        }
      }
    }
  }`;

async function fetchUser(login, token) {
  const repos = [];
  let after = null;
  for (;;) {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "stats-cards",
      },
      body: JSON.stringify({ query: QUERY, variables: { login, after } }),
    });
    if (!res.ok) throw new Error(`GitHub API returned ${res.status}: ${await res.text()}`);

    const { data, errors } = await res.json();
    if (errors?.length) throw new Error(`GitHub API error: ${errors.map((e) => e.message).join("; ")}`);
    if (!data?.user) throw new Error(`GitHub user "${login}" not found`);

    const { nodes, pageInfo } = data.user.repositories;
    repos.push(...nodes);
    if (!pageInfo.hasNextPage) return { ...data.user, repos };
    after = pageInfo.endCursor;
  }
}

// Same formula github-readme-stats used, so the grade stays comparable.
export function rank({ commits, prs, issues, reviews, stars, followers }) {
  const exponential = (x) => 1 - 2 ** -x;
  const logNormal = (x) => x / (1 + x);
  const score =
    (2 * exponential(commits / 250) +
      3 * exponential(prs / 50) +
      1 * exponential(issues / 25) +
      1 * exponential(reviews / 2) +
      4 * logNormal(stars / 50) +
      1 * logNormal(followers / 10)) /
    12;
  const percentile = (1 - score) * 100;
  const thresholds = [1, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100];
  const levels = ["S", "A+", "A", "A-", "B+", "B", "B-", "C+", "C"];
  return { level: levels[thresholds.findIndex((t) => percentile <= t)], percentile };
}

export function topLanguages(repos) {
  const totals = new Map();
  for (const repo of repos) {
    for (const { size, node } of repo.languages.edges) {
      if (HIDDEN_LANGUAGES.includes(node.name.toLowerCase())) continue;
      const entry = totals.get(node.name) ?? { name: node.name, color: node.color ?? "#8f98b8", size: 0 };
      entry.size += size;
      totals.set(node.name, entry);
    }
  }
  const top = [...totals.values()].sort((a, b) => b.size - a.size).slice(0, MAX_LANGUAGES);
  const sum = top.reduce((n, l) => n + l.size, 0);
  if (!sum) throw new Error("No languages found");
  return top.map((l) => ({ ...l, percent: (l.size / sum) * 100 }));
}

const escapeXml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function card(width, title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="195" viewBox="0 0 ${width} 195" role="img" aria-label="${escapeXml(title)}" font-family="'Segoe UI', Ubuntu, 'Helvetica Neue', sans-serif">
<rect width="${width}" height="195" rx="20" fill="${COLORS.background}"/>
<text x="25" y="36" font-size="18" font-weight="600" fill="${COLORS.title}">${escapeXml(title)}</text>
${body}
</svg>
`;
}

// Octicons, 16x16.
const ICONS = {
  star: "M8 .25a.75.75 0 01.673.418l1.882 3.815 4.21.612a.75.75 0 01.416 1.279l-3.046 2.97.719 4.192a.75.75 0 01-1.088.791L8 12.347l-3.766 1.98a.75.75 0 01-1.088-.79l.72-4.194L.818 6.374a.75.75 0 01.416-1.28l4.21-.611L7.327.668A.75.75 0 018 .25zm0 2.445L6.615 5.5a.75.75 0 01-.564.41l-3.097.45 2.24 2.184a.75.75 0 01.216.664l-.528 3.084 2.769-1.456a.75.75 0 01.698 0l2.77 1.456-.53-3.084a.75.75 0 01.216-.664l2.24-2.183-3.096-.45a.75.75 0 01-.564-.41L8 2.694z",
  commit:
    "M1.643 3.143L.427 1.927A.25.25 0 000 2.104V5.75c0 .138.112.25.25.25h3.646a.25.25 0 00.177-.427L2.715 4.215a6.5 6.5 0 11-1.18 4.458.75.75 0 10-1.493.154 8.001 8.001 0 101.6-5.684zM7.75 4a.75.75 0 01.75.75v2.992l2.028.812a.75.75 0 01-.557 1.392l-2.5-1A.75.75 0 017 8.25v-3.5A.75.75 0 017.75 4z",
  pr: "M7.177 3.073L9.573.677A.25.25 0 0110 .854v4.792a.25.25 0 01-.427.177L7.177 3.427a.25.25 0 010-.354zM3.75 2.5a.75.75 0 100 1.5.75.75 0 000-1.5zm-2.25.75a2.25 2.25 0 113 2.122v5.256a2.251 2.251 0 11-1.5 0V5.372A2.25 2.25 0 011.5 3.25zM11 2.5h-1V4h1a1 1 0 011 1v5.628a2.251 2.251 0 101.5 0V5A2.5 2.5 0 0011 2.5zm1 10.25a.75.75 0 111.5 0 .75.75 0 01-1.5 0zM3.75 12a.75.75 0 100 1.5.75.75 0 000-1.5z",
  issue:
    "M8 1.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM0 8a8 8 0 1116 0A8 8 0 010 8zm9 3a1 1 0 11-2 0 1 1 0 012 0zm-.25-6.25a.75.75 0 00-1.5 0v3.5a.75.75 0 001.5 0v-3.5z",
  repo: "M2 2.5A2.5 2.5 0 014.5 0h8.75a.75.75 0 01.75.75v12.5a.75.75 0 01-.75.75h-2.5a.75.75 0 110-1.5h1.75v-2h-8a1 1 0 00-.714 1.7.75.75 0 01-1.072 1.05A2.495 2.495 0 012 11.5v-9zm10.5-1V9h-8c-.356 0-.694.074-1 .208V2.5a1 1 0 011-1h8zM5 12.25v3.25a.25.25 0 00.4.2l1.45-1.087a.25.25 0 01.3 0L8.6 15.7a.25.25 0 00.4-.2v-3.25a.25.25 0 00-.25-.25h-3.5a.25.25 0 00-.25.25z",
};

export function statsCard(user) {
  const stats = {
    stars: user.repos.reduce((n, r) => n + r.stargazerCount, 0),
    commits: user.contributionsCollection.totalCommitContributions,
    prs: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    reviews: user.contributionsCollection.totalPullRequestReviewContributions,
    followers: user.followers.totalCount,
  };
  const rows = [
    ["star", "Total Stars", stats.stars],
    ["commit", "Commits (last year)", stats.commits],
    ["pr", "Total PRs", stats.prs],
    ["issue", "Total Issues", stats.issues],
    ["repo", "Contributed to", user.repositoriesContributedTo.totalCount],
  ].map(([icon, label, value], i) => {
    const y = 70 + i * 25;
    return `<path transform="translate(25 ${y - 13})" fill="${COLORS.icon}" d="${ICONS[icon]}"/>
<text x="52" y="${y}" font-size="14" font-weight="600" fill="${COLORS.text}">${label}</text>
<text x="290" y="${y}" font-size="14" font-weight="700" text-anchor="end" fill="${COLORS.text}">${value.toLocaleString("en-US")}</text>`;
  });

  const { level, percentile } = rank(stats);
  const circumference = 2 * Math.PI * 40;
  const filled = (circumference * (100 - percentile)) / 100;
  const ring = `<circle cx="385" cy="112" r="40" fill="none" stroke="${COLORS.title}" stroke-opacity="0.2" stroke-width="6"/>
<circle cx="385" cy="112" r="40" fill="none" stroke="${COLORS.title}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${filled.toFixed(1)} ${circumference.toFixed(1)}" transform="rotate(-90 385 112)"/>
<text x="385" y="120" font-size="24" font-weight="800" text-anchor="middle" fill="${COLORS.text}">${level}</text>`;

  return card(467, `${user.name || user.login}'s GitHub Stats`, [...rows, ring].join("\n"));
}

export function languagesCard(user) {
  const languages = topLanguages(user.repos);
  let x = 25;
  const bar = languages.map(({ color, percent }) => {
    const width = percent * 3;
    const rect = `<rect x="${x.toFixed(2)}" y="56" width="${width.toFixed(2)}" height="8" fill="${escapeXml(color)}"/>`;
    x += width;
    return rect;
  });
  const legend = languages.map(({ name, color, percent }, i) => {
    const left = 25 + (i % 2) * 155;
    const y = 93 + Math.floor(i / 2) * 25;
    return `<circle cx="${left + 5}" cy="${y - 4}" r="5" fill="${escapeXml(color)}"/>
<text x="${left + 17}" y="${y}" font-size="12" fill="${COLORS.text}">${escapeXml(name)} ${percent.toFixed(2)}%</text>`;
  });
  return card(
    350,
    "Top Languages",
    `<clipPath id="bar"><rect x="25" y="56" width="300" height="8" rx="4"/></clipPath>
<g clip-path="url(#bar)">${bar.join("")}</g>
${legend.join("\n")}`,
  );
}

export async function main(env = process.env) {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY_OWNER: login } = env;
  if (!token || !login) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY_OWNER must be set");

  // Draw both cards before writing either, so a failure keeps the previous ones.
  const user = await fetchUser(login, token);
  const cards = { "stats.svg": statsCard(user), "top-langs.svg": languagesCard(user) };

  await mkdir(OUT_DIR, { recursive: true });
  for (const [file, svg] of Object.entries(cards)) await writeFile(`${OUT_DIR}/${file}`, svg);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
