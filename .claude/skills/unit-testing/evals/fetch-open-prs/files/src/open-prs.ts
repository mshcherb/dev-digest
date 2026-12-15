import { normalizeTitle } from './normalize-title';

export interface OpenPr {
  number: number;
  title: string;
  author: string;
  draft: boolean;
}

interface GitHubPull {
  number: number;
  title: string;
  draft: boolean;
  user: { login: string } | null;
}

export async function fetchOpenPullRequests(repo: string): Promise<OpenPr[]> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new Error(`invalid repo "${repo}", expected owner/name`);
  }

  const token = process.env.GITHUB_TOKEN;
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`https://api.github.com/repos/${repo}/pulls?state=open&per_page=50`, { headers });
  if (res.status === 404) {
    throw new Error(`repo ${repo} not found`);
  }
  if (!res.ok) {
    throw new Error(`GitHub responded ${res.status}`);
  }

  const pulls = (await res.json()) as GitHubPull[];
  return pulls
    .map((p) => ({
      number: p.number,
      title: normalizeTitle(p.title),
      author: p.user?.login ?? 'ghost',
      draft: p.draft,
    }))
    .sort((a, b) => a.number - b.number);
}
