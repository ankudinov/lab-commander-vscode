# EOS SSH mock

A small SSH server for local development tests. It provides a synthetic EOS-style
CLI, with no EOS image or license required. Login is **lab / lab** (public test
credentials). Commands never execute a system shell or change the host.

## Start inside the development container

The development container definition includes Docker-in-Docker with Moby and
Compose v2.

```sh
docker compose -f examples/eos-mock/compose.yaml up --build -d
```

This starts three independent mocks on a dedicated internal bridge network,
`lab-commander-eos-mock`, with static container addresses and standard SSH ports:

| Instance | Container IP | SSH port | Prompt |
| --- | --- | --- | --- |
| eos1 | 10.127.127.1 | 22 | `eos1>` |
| eos2 | 10.127.127.2 | 22 | `eos2>` |
| eos3 | 10.127.127.3 | 22 | `eos3>` |

The subnet is `10.127.127.0/24`; the bridge gateway is explicitly `.254`, leaving
`.1` available for `eos1`. This subnet must not overlap another local container,
LAN, or VPN network. No host ports are published. Each mock runs as an
unprivileged user; a container-scoped sysctl permits binding port 22 without
additional capabilities.

The development container hosts the nested Docker daemon and bridge, so its
terminal can reach these IPs directly.
Use the IP addresses from that terminal; service DNS names `eos1`,
`eos2`, and `eos3` resolve inside containers attached to the lab network.
The outer host has no automatic route to these nested container IPs.

Alternatively, this Compose file can run on a local Linux host with rootful
Docker. For an existing Podman setup, use `podman compose` with its Compose
provider; direct host routing to the bridge depends on that runtime.

## Stop the mocks

From the same development-container terminal, gracefully stop all three with:

```sh
docker compose -f examples/eos-mock/compose.yaml stop eos1 eos2 eos3
```

To terminate all three immediately:

```sh
docker compose -f examples/eos-mock/compose.yaml kill eos1 eos2 eos3
```

Both commands leave the containers and network available to start again with
the `up` command. The mocks are separate from the main development container
and extension package.

## Start as a Python app

Target: this local development workspace. Python 3.10 or later with `venv`
support is required (Debian-based installations may need `python3-venv`):

```sh
cd examples/eos-mock
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server.py
```

The Python app starts one mock on `127.0.0.1:8022` by default. Connect with
`ssh -p 8022 lab@127.0.0.1` from the same environment. This option is for a
standalone smoke test; use Compose for the three requested addresses on port 22.
The Python app does not create network interfaces or assign addresses.
Stop it with Ctrl+C.

## Connect

From a terminal inside the development container running Docker-in-Docker:

```sh
ssh lab@10.127.127.1
ssh lab@10.127.127.2
ssh lab@10.127.127.3
```

Enter `lab` at the password prompt. For a single command, append `"show version"`
to the SSH command.

The mock generates a new SSH host key each launch. To avoid storing keys or
getting changed-key warnings for this disposable local mock, use these options
(shown for `eos1`):

```sh
ssh -F none -o UserKnownHostsFile=none -o GlobalKnownHostsFile=none -o StrictHostKeyChecking=no -o PubkeyAuthentication=no lab@10.127.127.1
```

Keep these options specific to this test endpoint.

Example session:

```text
eos1> enable
eos1# show version
Arista EOS mock (synthetic test device)
Hostname: eos1
Hardware version: mock
Software image version: 4.00.0-mock
Uptime: 1 hour
eos1# configure terminal
eos1(config)# description anything
OK (mock): command received; no action performed.
eos1(config)# end
eos1# exit
```

Canned commands: `show version`, `show hostname`, `show interfaces status`, and
`show running-config`. Prompt commands: `enable`, `disable`, `configure terminal`
(`conf t`), `end`, `exit`, `quit`, and `logout`. Terminal length/width commands
are accepted silently. Other commands get the generic response. Each session
starts at its configured hostname prompt. Configuration commands do not persist changes.

This is useful for SSH connectivity, terminal links, command sending, and simple
response handling. It does not emulate EOS syntax, permissions, structured
output, or platform behavior; real EOS parsers and automation drivers may need
more accurate fixtures. There is no eAPI, SCP, or SFTP support.

## Verify locally

In this directory, with the Python environment above:

```sh
.venv/bin/python -m unittest -v
```

The tests start temporary loopback-only servers and exercise SSH authentication,
exec requests, interactive prompts, independent sessions, and three named devices
on distinct loopback addresses sharing one port, using synthetic data.
These transport tests do not create the Compose network or verify static
addresses, port 22 permissions, or Docker-in-Docker startup and routing.
