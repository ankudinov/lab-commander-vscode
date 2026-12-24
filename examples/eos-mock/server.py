"""A synthetic EOS-style SSH endpoint for local development."""

import argparse
import asyncio

import asyncssh


class MockSSHServer(asyncssh.SSHServer):
    def begin_auth(self, username):
        return True

    def password_auth_supported(self):
        return True

    def validate_password(self, username, password):
        # These are deliberately public test credentials, never device credentials.
        return username == "lab" and password == "lab"


class CLI:
    """Keep prompt modes per session; commands never reach a system shell."""

    def __init__(self, hostname="eos-mock"):
        self.hostname = hostname
        self.mode = "user"

    @property
    def prompt(self):
        return {
            "user": f"{self.hostname}> ",
            "enable": f"{self.hostname}# ",
            "config": f"{self.hostname}(config)# ",
        }[self.mode]

    def run(self, command):
        command = " ".join(command.strip().lower().split())
        if not command:
            return "", False
        if command == "clear":
            # Clear the display and scrollback only when the client requests it.
            return "\x1b[2J\x1b[3J\x1b[H", False
        if command in ("quit", "logout"):
            return "", True
        if command == "exit":
            if self.mode == "config":
                self.mode = "enable"
                return "", False
            return "", True
        if command == "enable":
            self.mode = "enable"
            return "", False
        if command == "disable":
            self.mode = "user"
            return "", False
        if command in ("configure terminal", "conf t"):
            self.mode = "config"
            return "", False
        if command == "end":
            self.mode = "enable"
            return "", False
        if command.startswith("terminal length ") or command.startswith("terminal width "):
            return "", False
        responses = {
            "show version": (
                "Arista EOS mock (synthetic test device)\n"
                f"Hostname: {self.hostname}\n"
                "Hardware version: mock\n"
                "Software image version: 4.00.0-mock\n"
                "Uptime: 1 hour\n"
            ),
            "show hostname": f"Hostname: {self.hostname}\n",
            "show interfaces status": (
                "Port       Name       Status       Vlan     Duplex Speed\n"
                "Et1        test-link  connected    1        full   1G\n"
                "Et2                   notconnect   1        auto   auto\n"
            ),
            "show running-config": (
                "! Synthetic configuration; changes are not persisted\n"
                f"hostname {self.hostname}\n"
                "interface Ethernet1\n"
                "   description test-link\n"
                "end\n"
            ),
        }
        return responses.get(command, "OK (mock): command received; no action performed.\n"), False


async def handle_session(process, hostname="eos-mock"):
    cli = CLI(hostname)
    if process.command is not None:
        response, close = cli.run(process.command)
        process.stdout.write(response)
        # A PTY exec request runs an initial CLI command, then stays interactive.
        if not process.term_type or close:
            process.exit(0)
            return
    else:
        process.stdout.write("EOS mock: synthetic responses only.\n")
    try:
        while True:
            process.stdout.write(cli.prompt)
            line = await process.stdin.readline()
            if not line:
                break
            response, close = cli.run(line)
            process.stdout.write(response)
            if close:
                break
    except (asyncssh.SignalReceived, asyncssh.BreakReceived):
        pass
    finally:
        process.exit(0)


async def start_server(host="127.0.0.1", port=8022, hostname="eos-mock"):
    # Generate an in-memory key per launch; never read real SSH keys or config.
    key = asyncssh.generate_private_key("ssh-ed25519")
    return await asyncssh.create_server(
        MockSSHServer,
        host,
        port,
        config=None,
        server_host_keys=[key],
        process_factory=lambda process: handle_session(process, hostname),
        encoding="utf-8",
    )


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8022)
    parser.add_argument("--hostname", default="eos-mock")
    args = parser.parse_args()
    server = await start_server(args.host, args.port, args.hostname)
    print(f"{args.hostname} listening on port {server.get_port()}; test login: lab / lab", flush=True)
    async with server:
        await server.wait_closed()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
