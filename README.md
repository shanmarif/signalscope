# 🔭 SignalScope v2.0 — AI Trend Discovery Agent

Discovers trending AI products before they go mainstream. Uses Claude AI + web search to scan GitHub Trending, HackerNews, Reddit, and X/Twitter.

## Deploy to Vercel (5 min)

```bash
# 1. Push to GitHub
git init && git add . && git commit -m "SignalScope v2"
gh repo create signalscope --private --push

# 2. Deploy
# Go to vercel.com/new → import repo
# Add env var: ANTHROPIC_API_KEY = your-key
# Click Deploy → share the URL with your team
```

**Team members just open the URL — no API keys needed on their end.**

## How It Works

1. **Discovery** — Claude agent searches the web for trending AI repos
2. **Deep Scan** — Each product gets analyzed for GitHub velocity, community health, ecosystem buzz, funding
3. **Scoring** — Weighted composite: GitHub 30% + Community 25% + Ecosystem 25% + Funding 20%

## Local Dev

```bash
npm install
npm run dev
# Enter your Anthropic API key in the browser
```

## Env Vars

| Variable | Where | Required |
|----------|-------|----------|
| `ANTHROPIC_API_KEY` | Vercel dashboard | Yes (for team proxy) |
