import { glob } from "tinyglobby";

export default async () => {
  const filenames = await glob("*/**/*.html", { cwd: "working-examples" });
  return {
    files: filenames.sort().map((filename) => ({
      filename,
      label: filename.replace(/(\/?index)?\.html$/, ""),
    })),
  };
};
