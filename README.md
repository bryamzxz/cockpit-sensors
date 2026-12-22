# Cockpit Sensors

A [Cockpit](https://cockpit-project.org/) page for the hardware sensors of the
host: temperatures, fans, voltages, power draw and frequencies.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img alt="The Sensors page: highlights on top and one table per chip" src="docs/screenshot-light.png">
</picture>

> This repository is an actively maintained fork of
> [ocristopfer/cockpit-sensors](https://github.com/ocristopfer/cockpit-sensors).

## Features

- One table or card per chip, with the current value, its limit, the minimum,
  average and maximum of the session and a trend line.
- The hottest sensor, the fastest fan, the highest power draw and the highest
  frequency at a glance.
- Warnings when a reading approaches or exceeds the limits the hardware reports.
- Pin the sensors you care about to the top, and filter by chip or sensor.
- Celsius or Fahrenheit, a refresh every 2, 5 or 10 seconds, and CSV export of
  the session (up to 300 samples per sensor, kept in memory).
- Light and dark themes, following Cockpit.
- English, Spanish, German and Brazilian Portuguese.

The unit, the refresh interval and the pinned sensors are remembered in the
browser.

| Key | Action |
| --- | ------ |
| `/` | Search |
| `P` | Pause or resume |
| `U` | Switch between °C and °F |
| `V` | Switch between table and cards |

## Installation

Cockpit 361 or later is required.

On Debian or Ubuntu, install the package of the
[latest release](https://github.com/bryamzxz/cockpit-sensors/releases/latest):

```bash
curl -LO https://github.com/bryamzxz/cockpit-sensors/releases/latest/download/cockpit-sensors.deb
sudo apt install ./cockpit-sensors.deb
```

Anywhere else, [build it](#development) and copy the result:

```bash
sudo mkdir -p /usr/share/cockpit/sensors
sudo cp -r dist/. /usr/share/cockpit/sensors/
```

Reload Cockpit in the browser and open **Sensors** in the menu. There is no
service to restart.

The tools that do the reading are optional but recommended:

```bash
# Fedora / RHEL / CentOS
sudo dnf install lm_sensors nvme-cli smartmontools && sudo sensors-detect --auto
# Debian / Ubuntu
sudo apt install lm-sensors nvme-cli smartmontools && sudo sensors-detect --auto
```

## Where the readings come from

| Source | Readings |
| ------ | -------- |
| lm-sensors (`sensors`) | Every chip the kernel knows. The first choice: it honours your lm-sensors configuration |
| `/sys/class/hwmon` | The same chips, on hosts without lm-sensors |
| `/sys/class/powercap` | Power draw of the CPU package, cores and integrated GPU (Intel RAPL) |
| cpufreq | Frequency of every logical CPU |
| i915 | Actual frequency of Intel GPUs |
| nvme-cli, smartmontools | Temperature of the drives the kernel does not expose. Sleeping disks are left asleep |

The page works without administrative access. The drives read through nvme-cli
and smartmontools need it, and so does the power draw on most systems: turn it
on in Cockpit to see them.

If a source starts failing, its readings disappear, instead of staying frozen,
and come back when it recovers.

### Hiding inputs that measure nothing

Super I/O chips report every input they have, connected or not: a floating
thermistor input reads a constant 110 °C or -20 °C. Hide, rename or scale them
in the lm-sensors configuration:

```
# /etc/sensors.d/my-board.conf
chip "nct6798-*"
    ignore temp1
    label fan2 "CPU fan"
    label in0 "Vcore"
    compute in0 @*2, @/2
```

## Development

You need Node.js 20, npm, `make`, `git` and `gettext`.

```bash
./scripts/setup.sh    # fetch the Cockpit library, install dependencies, build
make devel-install    # link dist/ into ~/.local/share/cockpit
npm run dev           # rebuild on every change; reload Cockpit to see it
```

`make devel-uninstall` removes the link. After pulling changes,
`./scripts/maint.sh` refreshes whatever is out of date.

| Command | What it does |
| ------- | ------------ |
| `npm run build` | Build into `dist/`; `NODE_ENV=production` minifies it |
| `npm run test` | Run the [Vitest](https://vitest.dev/) suite with coverage; `test:watch` for a loop |
| `npm run lint` | ESLint |
| `npm run stylelint` | Stylelint; `stylelint:fix` corrects what it can |
| `npm run typecheck` | TypeScript, without emitting |

CI runs all of them on every pull request.

`pkg/lib` is the Cockpit shared library, pinned to a commit in the `Makefile`
so that local builds match CI. Its styles come first from `COCKPIT_DIR`, if set,
then from a checkout of Cockpit next to this one (`../cockpit`) and only then
from `pkg/lib`.

## Releasing

Push a tag with the version number. GitHub Actions builds the tarball and the
Debian package and attaches them to the release.

## Contributing

Contributions are welcome: see the guidelines in
[English](CONTRIBUTING_EN.md) or [Spanish](CONTRIBUTING.md).
