#!/usr/bin/env bash
# Playwright runs apt-get under sudo. APT_CONFIG from the runner user is not
# inherited there. Scope this override to one installation on a hosted runner.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 1

sources=/etc/apt/sources.list.d/ubuntu.sources
grep -Eq '^Signed-By:[[:space:]]+/usr/share/keyrings/ubuntu-archive-keyring[.]gpg[[:space:]]*$' "$sources"
empty=$(sudo mktemp -d /run/traveltribe-apt.XXXXXXXX)
conf=''
cleanup_ubuntu_sources() {
  if [[ -n "$conf" ]]; then sudo rm -f -- "$conf"; fi
  sudo rmdir -- "$empty"
}
trap cleanup_ubuntu_sources EXIT
conf=$(sudo mktemp /etc/apt/apt.conf.d/99traveltribeXXXXXXXX)
printf 'Dir::Etc::sourcelist "%s";\nDir::Etc::sourceparts "%s";\n' "$sources" "$empty" | sudo tee "$conf" >/dev/null

# Verify what the elevated package manager will read. Keep Ubuntu security
# updates, signing keys and the installer command unchanged.
effective=$(sudo apt-config dump)
grep -Fxiq "Dir::Etc::sourcelist \"$sources\";" <<< "$effective"
grep -Fxiq "Dir::Etc::sourceparts \"$empty\";" <<< "$effective"
"$@"
