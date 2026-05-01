// ─────────────────────────────────────────────────────────────────
//  MEGA Biblioteca · Servidor principal
//  Node.js + Express + megajs
// ─────────────────────────────────────────────────────────────────
require('dotenv').config();
const express  = require('express');
const cors     = require('cors');
const path     = require('path');
const { Storage } = require('megajs');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// ── Estado global ──────────────────────────────────────────────
let megaStorage  = null;   // instância autenticada
let cachedFiles  = [];     // lista de arquivos já carregados
let syncStatus   = 'disconnected'; // disconnected | connecting | connected | error
let syncError    = '';
let lastSync     = null;

// ── Extensões consideradas "livros" ────────────────────────────
const BOOK_EXTENSIONS = new Set([
  'pdf','epub','mobi','azw','azw3','djvu','fb2','cbz','cbr','txt','doc','docx'
]);

function isBook(name) {
  const ext = name.split('.').pop().toLowerCase();
  return BOOK_EXTENSIONS.has(ext);
}

function getExt(name) {
  return name.split('.').pop().toLowerCase();
}

function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024)       return `${bytes} B`;
  if (bytes < 1048576)    return `${(bytes/1024).toFixed(1)} KB`;
  if (bytes < 1073741824) return `${(bytes/1048576).toFixed(1)} MB`;
  return `${(bytes/1073741824).toFixed(2)} GB`;
}

// ── Percorre recursivamente o sistema de arquivos do MEGA ──────
async function walkNode(node, folderPath = '') {
  const results = [];

  if (!node.children) return results;

  for (const child of node.children) {
    const childPath = folderPath ? `${folderPath}/${child.name}` : child.name;

    if (child.directory) {
      // entra na pasta recursivamente
      const sub = await walkNode(child, childPath);
      results.push(...sub);
    } else if (isBook(child.name)) {
      // gera link de download temporário
      let downloadLink = '';
      try {
        downloadLink = await new Promise((resolve, reject) => {
          child.link((err, url) => {
            if (err) reject(err);
            else resolve(url);
          });
        });
      } catch (_) {
        downloadLink = '';
      }

      results.push({
        id:       child.nodeId || child.name,
        title:    child.name.replace(/\.[^.]+$/, ''), // sem extensão
        filename: child.name,
        ext:      getExt(child.name),
        size:     formatSize(child.size),
        sizeRaw:  child.size || 0,
        path:     childPath,
        folder:   folderPath || '/',
        link:     downloadLink,
        modified: child.timestamp ? new Date(child.timestamp * 1000).toISOString() : null,
      });
    }
  }

  return results;
}

// ── Conectar e sincronizar ─────────────────────────────────────
async function connectMega() {
  const email    = process.env.MEGA_EMAIL;
  const password = process.env.MEGA_PASSWORD;

  if (!email || !password) {
    syncStatus = 'error';
    syncError  = 'Credenciais não configuradas no arquivo .env';
    console.error('[MEGA] ❌', syncError);
    return;
  }

  syncStatus = 'connecting';
  syncError  = '';
  console.log('[MEGA] 🔄 Conectando como', email, '...');

  try {
    megaStorage = new Storage({ email, password, autologin: false });

    await new Promise((resolve, reject) => {
      megaStorage.login((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    console.log('[MEGA] ✅ Login bem-sucedido!');
    await syncFiles();

  } catch (err) {
    syncStatus = 'error';
    syncError  = err.message || 'Erro ao conectar com o MEGA';
    console.error('[MEGA] ❌ Erro de login:', syncError);
    megaStorage = null;
  }
}

async function syncFiles() {
  if (!megaStorage) return;

  syncStatus = 'syncing';
  console.log('[MEGA] 🔄 Sincronizando arquivos...');

  try {
    const root = megaStorage.root;
    const targetFolder = process.env.MEGA_FOLDER?.trim();

    let startNode = root;

    // Se configurou uma pasta específica, procura ela
    if (targetFolder) {
      const found = root.children?.find(
        c => c.directory && c.name.toLowerCase() === targetFolder.toLowerCase()
      );
      if (found) {
        startNode = found;
        console.log(`[MEGA] 📂 Usando pasta: ${targetFolder}`);
      } else {
        console.warn(`[MEGA] ⚠ Pasta "${targetFolder}" não encontrada. Listando tudo.`);
      }
    }

    cachedFiles = await walkNode(startNode);
    lastSync    = new Date().toISOString();
    syncStatus  = 'connected';

    console.log(`[MEGA] 📚 ${cachedFiles.length} livros encontrados.`);
  } catch (err) {
    syncStatus = 'error';
    syncError  = err.message;
    console.error('[MEGA] ❌ Erro ao listar arquivos:', err.message);
  }
}

// ── Rotas da API ───────────────────────────────────────────────

// Status da conexão
app.get('/api/status', (req, res) => {
  res.json({
    status:    syncStatus,
    error:     syncError,
    lastSync:  lastSync,
    total:     cachedFiles.length,
    email:     process.env.MEGA_EMAIL || '',
  });
});

// Listar livros (com busca e filtros)
app.get('/api/books', (req, res) => {
  const { q, ext, folder, sort } = req.query;

  let list = [...cachedFiles];

  if (q) {
    const lq = q.toLowerCase();
    list = list.filter(b =>
      b.title.toLowerCase().includes(lq) ||
      b.filename.toLowerCase().includes(lq) ||
      b.folder.toLowerCase().includes(lq)
    );
  }

  if (ext && ext !== 'todos') {
    list = list.filter(b => b.ext === ext);
  }

  if (folder) {
    list = list.filter(b => b.folder.includes(folder));
  }

  // Ordenação
  if (sort === 'name')    list.sort((a,b) => a.title.localeCompare(b.title));
  if (sort === 'size')    list.sort((a,b) => b.sizeRaw - a.sizeRaw);
  if (sort === 'recent')  list.sort((a,b) => (b.modified||'').localeCompare(a.modified||''));

  res.json({ total: list.length, books: list });
});

// Listar pastas disponíveis
app.get('/api/folders', (req, res) => {
  const folders = [...new Set(cachedFiles.map(b => b.folder))].sort();
  res.json({ folders });
});

// Forçar re-sincronização
app.post('/api/sync', async (req, res) => {
  if (syncStatus === 'connecting' || syncStatus === 'syncing') {
    return res.json({ ok: false, message: 'Sincronização já em andamento' });
  }

  if (!megaStorage) {
    await connectMega();
  } else {
    await syncFiles();
  }

  res.json({ ok: true, total: cachedFiles.length, lastSync });
});

// Reconectar com novas credenciais
app.post('/api/connect', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ ok: false, message: 'Email e senha obrigatórios' });
  }

  // Atualiza temporariamente as variáveis de ambiente (em memória)
  process.env.MEGA_EMAIL    = email;
  process.env.MEGA_PASSWORD = password;

  if (megaStorage) {
    try { megaStorage.close(); } catch (_) {}
    megaStorage = null;
  }

  cachedFiles = [];
  await connectMega();

  res.json({
    ok:      syncStatus !== 'error',
    status:  syncStatus,
    error:   syncError,
    total:   cachedFiles.length,
  });
});

// Serve o frontend para qualquer rota não-API
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// ── Inicialização ──────────────────────────────────────────────
app.listen(PORT, async () => {
  console.log(`\n🚀 Servidor rodando em http://localhost:${PORT}`);
  console.log('─'.repeat(50));

  const email = process.env.MEGA_EMAIL;
  if (email && email !== 'seu@email.com') {
    console.log(`[MEGA] Iniciando login automático como ${email}...`);
    await connectMega();
  } else {
    console.log('[MEGA] ⚠ Configure MEGA_EMAIL e MEGA_PASSWORD no arquivo .env');
    console.log('[MEGA] Ou faça login pela interface web em http://localhost:' + PORT);
  }
});
