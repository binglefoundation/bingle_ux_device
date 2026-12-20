// Print a Debug build's console messages, the engine's INFO lines included, from a device or
// emulator running against this checkout's Metro (issue #65).
//
// React Native 0.77 and later don't show console.log in Metro's terminal, and
// `xcrun devicectl device process launch --console` captures only native output. The messages
// are on the app's JavaScript debugger connection, which Metro proxies (the Chrome DevTools
// Protocol), so this attaches there, as React Native DevTools does:
//   - it finds the app's target in Metro's /json/list;
//   - it sends a local Origin header, without which Metro's proxy answers HTTP 401;
//   - it enables Runtime and Log, which also replays the messages buffered since the app
//     started, so attaching late still shows the start-up lines.
//
// Usage (with Metro running, from the repo root):
//   npm run logs
//   npm run logs -- --filter 'Engine|on_listening' --port 8081
//
// It runs until the app's debugger connection closes, as when the app is quit or can no longer
// reach Metro, then exits. It is one debugger client: opening React Native DevTools for the
// same app can displace it. `ws` comes with Metro, so it is always installed.

const http = require('http');
const WebSocket = require('ws');

function parseArgs(argv) {
  const opts = { port: 8081, filter: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) {
      opts.port = Number(argv[++i]);
    } else if (arg === '--filter' && argv[i + 1]) {
      opts.filter = new RegExp(argv[++i]);
    } else if (arg === '-h' || arg === '--help') {
      console.log(
        'Usage: node scripts/device_logs.js [--filter <regex>] [--port <metro port>]',
      );
      process.exit(0);
    } else {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    }
  }
  return opts;
}

function targets(port) {
  return new Promise((resolve, reject) => {
    http
      .get(`http://localhost:${port}/json/list`, res => {
        let body = '';
        res.on('data', chunk => (body += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(body).filter(t => t.webSocketDebuggerUrl));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject);
  });
}

// One console argument as text: its value when it has one, else its description.
function argText(arg) {
  if (arg.value === undefined) {
    return arg.description || arg.type;
  }
  return typeof arg.value === 'string' ? arg.value : JSON.stringify(arg.value);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  let list;
  try {
    list = await targets(opts.port);
  } catch (e) {
    console.error(
      `Metro isn't answering on port ${opts.port}: start it with npm start (${e.code || e.message})`,
    );
    process.exit(1);
  }
  if (!list.length) {
    console.error(
      'Metro has no app to attach to: start the Debug build and let it load its bundle.',
    );
    process.exit(1);
  }
  const target = list[list.length - 1];
  const ws = new WebSocket(target.webSocketDebuggerUrl, {
    origin: `http://localhost:${opts.port}`,
  });
  let id = 0;
  const send = method => ws.send(JSON.stringify({ id: ++id, method }));
  const print = (timestamp, level, text) => {
    const line = `${new Date(timestamp || Date.now()).toISOString()} [${level}] ${String(text).replace(/\n/g, ' ')}`;
    if (!opts.filter || opts.filter.test(line)) {
      process.stdout.write(`${line}\n`);
    }
  };

  ws.on('open', () => {
    console.error(`Attached to ${target.title}`);
    send('Runtime.enable');
    send('Log.enable');
  });
  ws.on('message', raw => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
      const p = msg.params;
      print(p.timestamp, p.type, (p.args || []).map(argText).join(' '));
    } else if (msg.method === 'Log.entryAdded') {
      const e = msg.params.entry;
      print(e.timestamp, `log:${e.level}`, e.text);
    }
  });
  ws.on('error', e => console.error(`Debugger connection error: ${e.message}`));
  ws.on('close', () => {
    console.error("The app's debugger connection closed.");
    process.exit(0);
  });
}

main();
