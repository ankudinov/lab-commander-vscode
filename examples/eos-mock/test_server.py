"""Exercise the real SSH transport with synthetic data on local ephemeral ports."""

import asyncio
from contextlib import AsyncExitStack
import unittest

import asyncssh

from server import start_server


async def expect(process, text):
    return await asyncio.wait_for(process.stdout.readuntil(text), timeout=5)


class SSHTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.server = await start_server(port=0)

    async def asyncTearDown(self):
        self.server.close()
        await self.server.wait_closed()

    def connect(self, password="lab", host="127.0.0.1", port=None):
        return asyncssh.connect(
            host,
            port=self.server.get_port() if port is None else port,
            username="lab",
            password=password,
            known_hosts=None,
            client_keys=[],
            agent_path=None,
            config=None,
        )

    async def test_exec_and_generic_response(self):
        async with self.connect() as connection:
            version = await connection.run("show version", check=True, timeout=5)
            self.assertIn("4.00.0-mock", version.stdout)
            generic = await connection.run("echo should-not-execute", check=True, timeout=5)
            self.assertIn("no action performed", generic.stdout)
            self.assertNotIn("should-not-execute", generic.stdout)

    async def test_interactive_modes_and_session_isolation(self):
        async with self.connect() as connection:
            async with connection.create_process(term_type="vt100") as process:
                login = await expect(process, "eos-mock> ")
                self.assertIn("synthetic responses only.", login)
                self.assertNotIn("\x1b[", login)
                process.stdin.write("clear\n")
                cleared = await expect(process, "eos-mock> ")
                self.assertIn("\x1b[2J\x1b[3J\x1b[Heos-mock> ", cleared)
                for command, expected in (
                    ("enable", "eos-mock# "),
                    ("configure terminal", "eos-mock(config)# "),
                    ("show hostname", "Hostname: eos-mock"),
                    ("exit", "eos-mock# "),
                    ("disable", "eos-mock> "),
                ):
                    process.stdin.write(command + "\n")
                    await expect(process, expected)
                process.stdin.write("logout\n")
                await asyncio.wait_for(process.wait_closed(), timeout=5)
            async with connection.create_process() as fresh:
                await expect(fresh, "eos-mock> ")
                fresh.stdin.write("exit\n")
                await asyncio.wait_for(fresh.wait_closed(), timeout=5)

    async def test_remote_clear_command_keeps_pty_interactive(self):
        async with self.connect() as connection:
            cleared = await connection.run("clear", check=True, timeout=5)
            self.assertEqual(cleared.stdout, "\x1b[2J\x1b[3J\x1b[H")
            async with connection.create_process("clear", term_type="vt100") as process:
                login = await expect(process, "eos-mock> ")
                self.assertEqual(login, "\x1b[2J\x1b[3J\x1b[Heos-mock> ")
                process.stdin.write("show hostname\n")
                await expect(process, "Hostname: eos-mock")
                process.stdin.write("logout\n")
                await asyncio.wait_for(process.wait_closed(), timeout=5)

    async def test_wrong_password_is_rejected(self):
        with self.assertRaises(asyncssh.PermissionDenied):
            async with self.connect(password="wrong"):
                self.fail("Unexpected authentication success")

    async def test_three_named_devices_on_different_addresses(self):
        async with AsyncExitStack() as stack:
            port = 0
            devices = (("eos1", "127.0.0.2"), ("eos2", "127.0.0.3"), ("eos3", "127.0.0.4"))
            for hostname, host in devices:
                server = await start_server(host=host, port=port, hostname=hostname)
                await stack.enter_async_context(server)
                port = server.get_port()
            for hostname, host in devices:
                async with self.connect(host=host, port=port) as connection:
                    for command, expected in (
                        ("show hostname", f"Hostname: {hostname}\n"),
                        ("show running-config", f"hostname {hostname}\n"),
                        ("show version", f"Hostname: {hostname}\n"),
                    ):
                        result = await connection.run(command, check=True, timeout=5)
                        self.assertIn(expected, result.stdout)
                    async with connection.create_process() as process:
                        await expect(process, f"{hostname}> ")
                        process.stdin.write("enable\n")
                        await expect(process, f"{hostname}# ")
                        process.stdin.write("exit\n")
                        await asyncio.wait_for(process.wait_closed(), timeout=5)


if __name__ == "__main__":
    unittest.main()
