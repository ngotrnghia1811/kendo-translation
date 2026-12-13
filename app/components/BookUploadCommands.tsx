import { isBookStoreName } from "@/lib/book-run-rules";

const APP_FOLDER = "/Users/nghiango-mbp/git_repo/git_upload/reimplementation-folder/kendo-translation-viewer/app";

export default function BookUploadCommands({ slug }: { slug: string }) {
  if (!isBookStoreName(slug)) return null;
  const command = `node scripts/sync-runs.mjs --url https://pb-v2.kendotranslation.com --opens-from http://127.0.0.1:8090 --superuser EMAIL --opens-superuser EMAIL2 --book ${slug}`;
  return (
    <section className="rounded border border-line bg-white p-4">
      <h2 className="mb-2 font-semibold">Upload to the live site</h2>
      <p className="text-sm text-muted">Run these commands from <code className="wrap-anywhere">{APP_FOLDER}</code>.</p>
      <p className="mt-2 text-sm text-muted">Read the dry run first. The second command writes to the live site.</p>
      <pre className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm"><code>{command}</code></pre>
      <pre className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm"><code>{`${command} --apply`}</code></pre>
    </section>
  );
}
