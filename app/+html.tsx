import { ScrollViewStyleReset } from "expo-router/html";

/**
 * Root HTML for static web export (Netlify). Ensures full-height layout for the phone shell.
 */
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover"
        />
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
              html, body, #root { height: 100%; }
              body { margin: 0; background: #2a2a2e; }
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
