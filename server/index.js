// ─────────────────────────────────────────────────────────────────
//  MEGA Biblioteca · Servidor principal (VERSÃO PÚBLICA)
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

// ── Configuração da pasta específica do Mega ───────────────────
const MEGA_FOLDER_URL = 'https://mega.nz/folder/SzYVRJrQ#bBKFBRSe30AAepDyXSbqMA';
const TARGET_PATH = 'Biblioteca de Livros'; // Pasta específica

// ── Estado global ──────────────────────────────────────────────
let megaFolder   = null;   // instância da pasta pública
let cachedFiles  = [];     // lista de arquivos já carregados
let syncStatus   = 'disconnected';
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
        title:    child.name.replace(/\.[^.]+$/, ''),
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

// ── Conectar à pasta pública do Mega (SEM LOGIN) ───────────────
async function connectMegaPublic() {
  syncStatus = 'connecting';
  syncError  = '';
  console.log('[MEGA] 🔄 Conectando à pasta pública...');

  try {
    // Conectar diretamente à pasta pública (sem autenticação)
    megaFolder = Storage.fromURL(MEGA_FOLDER_URL);
    
    await megaFolder.loadAttributes();
    
    console.log('[MEGA] ✅ Conectado à pasta pública!');
    
    // Buscar a subpasta "Biblioteca de Livros"
    await syncFiles();
    
  } catch (err) {
    syncStatus = 'error';
    syncError  = err.message || 'Erro ao conectar com a pasta pública do MEGA';
    console.error('[MEGA] ❌ Erro de conexão:', syncError);
    megaFolder = null;
  }
}

async function syncFiles() {
  if (!megaFolder) return;

  syncStatus = 'syncing';
  console.log('[MEGA] 🔄 Sincronizando arquivos...');

  try {
    let startNode = megaFolder;
    
    // Procurar a pasta "Biblioteca de Livros" dentro da pasta do link
    if (TARGET_PATH && megaFolder.children) {
      const found = megaFolder.children.find(
        c => c.directory && c.name === TARGET_PATH
      );
      if (found) {
        startNode = found;
        console.log(`[MEGA] 📂 Pasta encontrada: ${TARGET_PATH}`);
      } else {
        console.warn(`[MEGA] ⚠ Pasta "${TARGET_PATH}" não encontrada. Listando tudo.`);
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

// ── Rotas da API (TODAS PÚBLICAS) ──────────────────────────────

// Status da conexão (agora público)
app.get('/api/status', (req, res) => {
  res.json({
    status:    syncStatus,
    error:     syncError,
    lastSync:  lastSync,
    total:     cachedFiles.length,
    public:    true,
    folder:    TARGET_PATH
  });
});

// Listar livros (com busca e filtros) - TOTALMENTE PÚBLICO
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

// Forçar re-sincronização (agora público também)
app.post('/api/sync', async (req, res) => {
  if (syncStatus === 'connecting' || syncStatus === 'syncing') {
    return res.json({ ok: false, message: 'Sincronização já em andamento' });
  }

  await syncFiles();
  res.json({ ok: true, total: cachedFiles.length, lastSync });
});

// REMOVI a rota /api/connect pois não precisa mais de login

// Rota de download direto (opcional, se quiser baixar os arquivos)
app.get('/api/download/:filename', async (req, res) => {
  try {
    const filename = req.params.filename;
    const file = cachedFiles.find(f => f.filename === filename);
    
    if (!file || !file.link) {
      return res.status(404).json({ error: 'Arquivo não encontrado' });
    }
    
    // Redirecionar para o link do Mega
    res.redirect(file.link);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao gerar download' });
  }
});

// Serve o frontend para qualquer rota não-API
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// ── Inicialização ──────────────────────────────────────────────
app.listen(PORT, async () => {
  console.log(`\n🚀 Servidor rodando em http://localhost:${PORT}`);
  console.log('─'.repeat(50));
  console.log('[MEGA] 🌐 Modo PÚBLICO - Sem necessidade de login');
  console.log('[MEGA] 📁 Pasta alvo: Biblioteca de Livros');
  console.log('[MEGA] 🔗 Link: https://mega.nz/folder/SzYVRJrQ#bBKFBRSe30AAepDyXSbqMA');
  console.log('─'.repeat(50));
  
  await connectMegaPublic();
});
