# 📚 Biblioteca MEGA — Guia de Instalação

Servidor Node.js que faz login automático na sua conta MEGA e sincroniza todos os seus livros em um site bonito.

---

## ✅ Pré-requisitos

- **Node.js** versão 18 ou superior → https://nodejs.org
- Uma conta no **MEGA** → https://mega.nz

---

## 🚀 Como instalar e rodar

### 1. Instalar dependências

Abra o terminal na pasta do projeto e execute:

```bash
npm install
```

### 2. Configurar suas credenciais

Edite o arquivo `.env`:

```env
MEGA_EMAIL=seu@email.com
MEGA_PASSWORD=suasenha
PORT=3000

# Opcional: nome de uma pasta específica do MEGA para listar
# Exemplo: MEGA_FOLDER=Livros
MEGA_FOLDER=
```

### 3. Iniciar o servidor

```bash
npm start
```

Você verá no terminal:

```
🚀 Servidor rodando em http://localhost:3000
[MEGA] 🔄 Conectando como seu@email.com ...
[MEGA] ✅ Login bem-sucedido!
[MEGA] 🔄 Sincronizando arquivos...
[MEGA] 📚 47 livros encontrados.
```

### 4. Abrir no navegador

Acesse: **http://localhost:3000**

---

## 🔐 Login pela interface web

Se preferir não colocar a senha no `.env`, você pode deixar em branco e usar o botão **"🔑 Entrar no MEGA"** no site — ele conecta em tempo real.

---

## 📁 Formatos de livros suportados

| Formato | Extensão |
|---------|----------|
| PDF | `.pdf` |
| E-book | `.epub`, `.mobi`, `.azw`, `.azw3` |
| Texto | `.txt` |
| Word | `.doc`, `.docx` |
| Quadrinhos | `.cbz`, `.cbr` |
| DjVu | `.djvu` |
| FictionBook | `.fb2` |

---

## 🔄 Sincronização automática

- Ao abrir o site, o status é verificado automaticamente a cada 30 segundos
- Use o botão **↻ Sincronizar** para forçar atualização imediata
- Os links de download são gerados direto pela API do MEGA

---

## 📂 Usar uma pasta específica

Se seus livros estão numa pasta chamada "Livros" no MEGA:

```env
MEGA_FOLDER=Livros
```

O servidor vai listar apenas os arquivos dentro dessa pasta.

---

## 🛑 Problemas comuns

| Problema | Solução |
|----------|---------|
| `Erro de login` | Verifique email/senha no `.env` |
| `0 livros encontrados` | Certifique-se que os arquivos têm extensões suportadas |
| `Não abre no navegador` | Verifique se o servidor está rodando no terminal |
| `Link de download não funciona` | Links do MEGA expiram; use ↻ Sincronizar para renovar |

---

## 🌐 Hospedar online (opcional)

Para acessar de qualquer lugar, você pode hospedar em:

- **Railway** → https://railway.app (gratuito)
- **Render** → https://render.com (gratuito)
- **VPS** qualquer (DigitalOcean, Hostinger, etc.)

Adicione as variáveis de ambiente `MEGA_EMAIL` e `MEGA_PASSWORD` no painel do serviço escolhido.

---

## 🔒 Segurança

- Suas credenciais ficam apenas no arquivo `.env` do seu servidor
- O navegador nunca acessa o MEGA diretamente
- Nunca compartilhe o arquivo `.env`
