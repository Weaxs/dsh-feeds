export function releaseVersion(tag: string) {
  const match =
    /^v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)$/.exec(
      tag,
    );
  if (!match || match[0] !== tag)
    throw Error("Expected a release tag like v1.2.3 or v1.2.3-rc.1");
  const version = match[1];
  const [core, ...rest] = version.split("-");
  if (
    version.length > 256 ||
    core.split(".").some((n) => !Number.isSafeInteger(Number(n))) ||
    rest
      .join("-")
      .split(".")
      .some((s) => /^0\d+$/.test(s))
  )
    throw Error("Invalid npm release version");
  return version;
}

export function releaseMetadata(tag: string, prerelease: boolean) {
  const version = releaseVersion(tag);
  return {
    file: "dsh-feeds-" + version + ".tgz",
    channel: prerelease || version.includes("-") ? "next" : "latest",
  };
}
if (import.meta.main) {
  const { file, channel } = releaseMetadata(
    process.env.RELEASE_TAG ?? "",
    process.env.RELEASE_PRERELEASE === "true",
  );
  console.log("file=" + file);
  console.log("channel=" + channel);
}
