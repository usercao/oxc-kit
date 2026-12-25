# Releasing

This package publishes through npm Trusted Publishing and GitHub Actions. npm Publishing access is configured to **Require two-factor authentication and disallow tokens**.

Do not add an `NPM_TOKEN` or `NODE_AUTH_TOKEN` secret. The publish workflow uses GitHub OIDC short-lived credentials and automatically generates npm provenance.

## Prerequisites

Before releasing, confirm:

- CI passes on `main`.
- `repository.url` in `package.json` still points to `usercao/oxc-kit`.
- npm Trusted Publisher still authorizes `usercao/oxc-kit` and `.github/workflows/publish.yml` for `npm publish`.

Run the complete local check:

```sh
yarn check
```

## Update Oxfmt and Oxlint

`oxfmt` and `oxlint` use `~` ranges because `oxc-kit` relies on an internal Oxc API that can change in minor releases. Users only get a new minor version after `oxc-kit` updates the range and publishes a release. Keep the `~` ranges, and run `yarn check` after every update.

## Publish a release

On GitHub, create and publish a release from `main`. In the **Choose a tag** field, enter a complete npm version without a `v` prefix, for example `0.8.0`, and let GitHub create the tag automatically.

For a prerelease, use a complete prerelease version such as `0.8.0-beta.1` and select **Set as a pre-release** in GitHub. Stable releases publish with the npm `latest` tag; GitHub prereleases publish with the npm `next` tag.

No local `npm version` or `git tag` command is needed, and the version in `package.json` does not need to be updated: the workflow sets it from the release tag without committing the change.

Publishing the GitHub release triggers `.github/workflows/publish.yml`. The workflow:

- Installs dependencies from `yarn.lock`.
- Uses the release tag as the npm package version and rejects a `v` prefix or incomplete version.
- Runs `yarn check` and packs the tarball in a `build` job without publishing permissions.
- Exchanges GitHub's OIDC identity for a short-lived npm credential in a separate `publish` job, which only downloads and publishes that tarball.
- Publishes stable releases to npm with the `latest` tag and prereleases with the `next` tag, including provenance.

If publishing fails with `ENEEDAUTH`, verify the trusted publisher's repository and workflow filename before changing any npm access settings. Do not work around the failure by creating a long-lived automation token.
