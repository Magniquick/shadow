use serde_json::{json, Value};
use signal_hook::consts::signal::SIGUSR1;
use signal_hook::iterator::Signals;
use std::env;
use std::fs;
use std::io::{self, Read, Write};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::process::{ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

const HOST_NAME: &str = "dev.shadow.local_integration";
const REQUIRED_COLOR_KEYS: [&str; 8] = [
    "bg1", "bg2", "bg3", "txt1", "txt2", "txt3", "txt4", "txtErr",
];

type SharedClients = Arc<Mutex<Vec<Arc<Mutex<UnixStream>>>>>;
type SharedPlasma = Arc<Mutex<Option<ChildStdin>>>;

fn xdg_config_home() -> PathBuf {
    env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| env::var_os("HOME").map(|home| PathBuf::from(home).join(".config")))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn runtime_dir() -> PathBuf {
    env::var_os("XDG_RUNTIME_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(format!("/run/user/{}", unsafe { libc_getuid() })))
}

unsafe fn libc_getuid() -> u32 {
    extern "C" {
        fn getuid() -> u32;
    }
    getuid()
}

fn default_theme_path() -> PathBuf {
    xdg_config_home().join("shadow/newtab-theme.json")
}

fn default_socket_path() -> PathBuf {
    runtime_dir().join("shadow-native-host.sock")
}

fn read_framed<R: Read>(reader: &mut R) -> io::Result<Option<Value>> {
    let mut len_buf = [0_u8; 4];
    match reader.read_exact(&mut len_buf) {
        Ok(()) => {}
        Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(None),
        Err(error) if error.kind() == io::ErrorKind::WouldBlock => return Ok(None),
        Err(error) => return Err(error),
    }

    let len = u32::from_le_bytes(len_buf) as usize;
    let mut payload = vec![0_u8; len];
    reader.read_exact(&mut payload)?;
    serde_json::from_slice(&payload)
        .map(Some)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))
}

fn write_framed<W: Write>(writer: &mut W, message: &Value) -> io::Result<()> {
    let payload = serde_json::to_vec(message)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    writer.write_all(&(payload.len() as u32).to_le_bytes())?;
    writer.write_all(&payload)?;
    writer.flush()
}

fn debug_message(message: impl Into<String>) -> Value {
    json!({
        "subsystem": "debug",
        "action": "warning",
        "payload": {
            "message": message.into(),
            "category": "shadow-native-host"
        }
    })
}

fn load_theme_message(theme_path: &Path) -> io::Result<Option<Value>> {
    let raw = match fs::read_to_string(theme_path) {
        Ok(raw) => raw,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };

    let data: Value = serde_json::from_str(&raw)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    let colors = data.get("colors").unwrap_or(&data);
    let object = colors.as_object().ok_or_else(|| {
        io::Error::new(
            io::ErrorKind::InvalidData,
            "theme colors must be a JSON object",
        )
    })?;

    let mut out = serde_json::Map::new();
    for key in REQUIRED_COLOR_KEYS {
        let value = object
            .get(key)
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
            .ok_or_else(|| {
                io::Error::new(
                    io::ErrorKind::InvalidData,
                    format!("theme is missing required color key: {key}"),
                )
            })?;
        out.insert(key.to_string(), Value::String(value.to_string()));
    }

    Ok(Some(json!({
        "subsystem": "theme",
        "action": "changed",
        "payload": { "colors": Value::Object(out) }
    })))
}

fn send_to_client(client: &Arc<Mutex<UnixStream>>, message: &Value) -> io::Result<()> {
    let mut stream = client.lock().expect("client mutex poisoned");
    write_framed(&mut *stream, message)
}

fn broadcast(clients: &SharedClients, message: &Value) {
    let mut clients = clients.lock().expect("clients mutex poisoned");
    clients.retain(|client| send_to_client(client, message).is_ok());
}

fn send_theme_to_client(client: &Arc<Mutex<UnixStream>>, theme_path: &Path) {
    match load_theme_message(theme_path) {
        Ok(Some(message)) => {
            let _ = send_to_client(client, &message);
        }
        Ok(None) => {}
        Err(error) => {
            let _ = send_to_client(
                client,
                &debug_message(format!("failed to load theme: {error}")),
            );
        }
    }
}

fn broadcast_theme(clients: &SharedClients, theme_path: &Path) {
    match load_theme_message(theme_path) {
        Ok(Some(message)) => broadcast(clients, &message),
        Ok(None) => {}
        Err(error) => broadcast(
            clients,
            &debug_message(format!("failed to load theme: {error}")),
        ),
    }
}

fn spawn_plasma_proxy(clients: SharedClients) -> SharedPlasma {
    let plasma_host = env::var("SHADOW_PLASMA_HOST")
        .unwrap_or_else(|_| "plasma-browser-integration-host".to_string());
    let mut child = match Command::new(&plasma_host)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
    {
        Ok(child) => child,
        Err(error) => {
            eprintln!("failed to spawn {plasma_host}: {error}");
            return Arc::new(Mutex::new(None));
        }
    };

    let stdin = child.stdin.take();
    if let Some(mut stdout) = child.stdout.take() {
        thread::spawn(move || loop {
            match read_framed(&mut stdout) {
                Ok(Some(message)) => broadcast(&clients, &message),
                Ok(None) => break,
                Err(error) => {
                    broadcast(
                        &clients,
                        &debug_message(format!("failed to read plasma host message: {error}")),
                    );
                    break;
                }
            }
        });
    }

    Arc::new(Mutex::new(stdin))
}

fn forward_to_plasma(plasma: &SharedPlasma, client: &Arc<Mutex<UnixStream>>, message: &Value) {
    let mut plasma = plasma.lock().expect("plasma mutex poisoned");
    if let Some(stdin) = plasma.as_mut() {
        if write_framed(stdin, message).is_ok() {
            return;
        }
        *plasma = None;
    }

    let _ = send_to_client(
        client,
        &debug_message("plasma-browser-integration-host not available"),
    );
}

fn handle_client_message(
    message: Value,
    client: &Arc<Mutex<UnixStream>>,
    plasma: &SharedPlasma,
    theme_path: &Path,
) {
    let subsystem = message.get("subsystem").and_then(Value::as_str);
    let event = message.get("event").and_then(Value::as_str);

    match (subsystem, event) {
        (Some("theme"), Some("get")) => send_theme_to_client(client, theme_path),
        (Some("settings" | "downloads"), _) => forward_to_plasma(plasma, client, &message),
        _ => {}
    }
}

fn handle_client(
    mut reader: UnixStream,
    client: Arc<Mutex<UnixStream>>,
    plasma: SharedPlasma,
    theme_path: PathBuf,
) {
    loop {
        match read_framed(&mut reader) {
            Ok(Some(message)) => handle_client_message(message, &client, &plasma, &theme_path),
            Ok(None) => return,
            Err(error) => {
                let _ = send_to_client(
                    &client,
                    &debug_message(format!("failed to read native bridge message: {error}")),
                );
                return;
            }
        }
    }
}

fn run_daemon(socket_path: PathBuf, theme_path: PathBuf) -> io::Result<()> {
    if let Some(parent) = socket_path.parent() {
        fs::create_dir_all(parent)?;
    }
    let _ = fs::remove_file(&socket_path);
    let listener = UnixListener::bind(&socket_path)?;

    let clients: SharedClients = Arc::new(Mutex::new(Vec::new()));
    let plasma = spawn_plasma_proxy(Arc::clone(&clients));

    {
        let clients = Arc::clone(&clients);
        let theme_path = theme_path.clone();
        thread::spawn(move || {
            let mut signals = Signals::new([SIGUSR1]).expect("failed to install signal handler");
            for _ in signals.forever() {
                broadcast_theme(&clients, &theme_path);
            }
        });
    }

    for stream in listener.incoming() {
        let stream = stream?;
        let writer = Arc::new(Mutex::new(stream.try_clone()?));
        send_theme_to_client(&writer, &theme_path);
        clients
            .lock()
            .expect("clients mutex poisoned")
            .push(Arc::clone(&writer));

        let plasma = Arc::clone(&plasma);
        let theme_path = theme_path.clone();
        thread::spawn(move || handle_client(stream, writer, plasma, theme_path));
    }

    Ok(())
}

fn start_service() {
    let _ = Command::new("systemctl")
        .args(["--user", "start", "shadow-native-host.service"])
        .status();
}

fn connect_socket(socket_path: &Path) -> io::Result<UnixStream> {
    match UnixStream::connect(socket_path) {
        Ok(stream) => Ok(stream),
        Err(first_error) => {
            start_service();
            thread::sleep(Duration::from_millis(200));
            UnixStream::connect(socket_path).map_err(|_| first_error)
        }
    }
}

fn run_native_bridge(socket_path: PathBuf) -> io::Result<()> {
    let socket = connect_socket(&socket_path)?;
    let mut socket_reader = socket.try_clone()?;
    let mut socket_writer = socket;

    let stdout_thread = thread::spawn(move || -> io::Result<()> {
        let stdout = io::stdout();
        let mut stdout = stdout.lock();
        while let Some(message) = read_framed(&mut socket_reader)? {
            write_framed(&mut stdout, &message)?;
        }
        Ok(())
    });

    let stdin = io::stdin();
    let mut stdin = stdin.lock();
    while let Some(message) = read_framed(&mut stdin)? {
        write_framed(&mut socket_writer, &message)?;
    }

    let _ = stdout_thread.join();
    Ok(())
}

fn print_manifest(binary_path: PathBuf) {
    let extension_id = "nnkannfjgjmdjjcjdbikonhpaijkgcac";
    println!(
        "{}",
        json!({
            "name": HOST_NAME,
            "description": "Shadow local newtab native integration host",
            "path": binary_path,
            "type": "stdio",
            "allowed_origins": [format!("chrome-extension://{extension_id}/")]
        })
    );
}

fn main() -> io::Result<()> {
    let mut args = env::args().skip(1);
    let command = args.next();
    let socket_path = env::var_os("SHADOW_NATIVE_SOCKET")
        .map(PathBuf::from)
        .unwrap_or_else(default_socket_path);
    let theme_path = env::var_os("SHADOW_THEME_FILE")
        .map(PathBuf::from)
        .unwrap_or_else(default_theme_path);

    match command.as_deref() {
        Some("--daemon") | Some("daemon") => run_daemon(socket_path, theme_path),
        Some("--print-manifest") => {
            let path = args
                .next()
                .map(PathBuf::from)
                .unwrap_or(env::current_exe()?);
            print_manifest(path);
            Ok(())
        }
        _ => run_native_bridge(socket_path),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn framed_messages_round_trip() {
        let message = json!({"subsystem":"theme","event":"get"});
        let mut bytes = Vec::new();
        write_framed(&mut bytes, &message).unwrap();

        let mut cursor = Cursor::new(bytes);
        assert_eq!(read_framed(&mut cursor).unwrap(), Some(message));
    }

    #[test]
    fn theme_loader_accepts_nested_colors() {
        let dir = env::temp_dir().join(format!("shadow-theme-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("theme.json");
        fs::write(
            &path,
            r##"{"colors":{"bg1":"#000001","bg2":"#000002","bg3":"#000003","txt1":"#000004","txt2":"#000005","txt3":"#000006","txt4":"#000007","txtErr":"#000008"}}"##,
        )
        .unwrap();

        let message = load_theme_message(&path).unwrap().unwrap();
        assert_eq!(message["subsystem"], "theme");
        assert_eq!(message["action"], "changed");
        assert_eq!(message["payload"]["colors"]["txtErr"], "#000008");

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn theme_loader_rejects_missing_keys() {
        let dir = env::temp_dir().join(format!("shadow-theme-missing-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("theme.json");
        fs::write(&path, r##"{"colors":{"bg1":"#000001"}}"##).unwrap();

        assert!(load_theme_message(&path).is_err());

        let _ = fs::remove_dir_all(dir);
    }
}
