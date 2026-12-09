This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Writing model selection

Apply the Supabase migrations through `0010_writing_model.sql` and start the web server in a shell that exports your provider keys. Open **Profile → Writing model**, choose a provider, select a model and click **Use selected model**. Each signed-in writer can set a preference. The next idea, outline or slide revision reads it immediately. **Use server default** restores the existing AI configuration.

The selector reads the installed Ollama catalog and the model lists for providers configured in the server environment. The primary credential names are `OLLAMA_CLOUD_API_KEY`, `GROQ_API_KEY`, `MISTRAL_API_KEY`, `META_MUSE_API_KEY`, `OPENCODE_GO_API_KEY` and `OPENROUTER_API_KEY`. For a deployment authorized by Z.AI, the dedicated **Z.AI Coding Plan** adapter reads `ZAI_CODING_PLAN_API_KEY` or `ZAI_API_KEY` from the server environment. Bind the subscriber’s profile UUID in `ZAI_CODING_PLAN_USER_ID`. The picker uses the published Personal Coding Plan catalog and displays base credits per 10,000 tokens. The adapter uses only the Coding Plan Chat Completions endpoint. See the [integration research](../docs/research/zai-coding-plan-integration.md) for eligibility and key billing. Direct Anthropic, OpenAI, Gemini and a configured OpenAI-compatible endpoint also have adapters. The browser receives model metadata and the saved IDs. Keys stay on the server. See the [catalog sources and pricing notes](../docs/research/writing-model-catalogs.md).

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
