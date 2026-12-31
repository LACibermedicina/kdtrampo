# KD.trampo

Estima as cidades com mais chance de alocação nas vagas do **Mais Médicos (46º ciclo)** para cada perfil de candidato: quanto menos uma cidade atrai candidatos, maior a chance. Painel em tela única, com mapa voxel, gráficos e filtros.

- **Usuários** entram com um email antes de começar. O app registra os municípios que cada um busca, abre ou marca como 1ª/2ª opção.
- **Master** (`/master`, com o código gerado na instalação): vê o interesse por município e os emails, filtra as cidades que ninguém buscou (ou com até N interessados), reserva vagas (que somem para os demais) e baixa os registros em CSV.

## Instalar no servidor (Ubuntu/Debian, como root)

```bash
git clone https://github.com/LACibermedicina/kdtrampo.git /opt/kdtrampo
bash /opt/kdtrampo/deploy/install.sh kdtrampo.m3d.pro
```

O script instala o Node 20 se faltar, escolhe uma **porta livre acima de 1000** (a partir de 3107), cria o serviço `kdtrampo` (systemd), configura o **nginx** para encaminhar `kdtrampo.m3d.pro` para essa porta e tenta o HTTPS com o certbot. No fim ele mostra a porta e o **código master** (guarde: só aparece na primeira instalação; fica em `/etc/kdtrampo.env`).

Para atender também o endereço antigo: `bash /opt/kdtrampo/deploy/install.sh kdtrampo.m3d.pro kdubs.m3d.pro`.

O DNS de `kdtrampo.m3d.pro` já precisa apontar para o servidor (registro A).

Atualizar: `bash /opt/kdtrampo/deploy/update.sh`. Para atualizar a cada push, crie os segredos `DEPLOY_HOST`, `DEPLOY_KEY` (chave SSH privada) e, se não for root, `DEPLOY_USER` no GitHub.

## Rodar localmente

```bash
MASTER_TOKEN=um-codigo-com-16-ou-mais-caracteres node server.js   # http://127.0.0.1:3107
```

Variáveis: `PORT`, `HOST` (padrão 127.0.0.1), `DATA_DIR` (padrão `./data`), `MASTER_TOKEN`.

## Dados e privacidade

Os registros ficam em `DATA_DIR` (`users.json`, `sessions.json`, `eventos.jsonl`, `reservas.json`). O email não é verificado; o usuário concorda, na entrada, que o email e os municípios buscados ficam visíveis para o administrador. Fontes dos dados públicos: IBGE, INEP, CNES, editais do Mais Médicos e SESAI (detalhes em Ajustes > Fontes, no app).
