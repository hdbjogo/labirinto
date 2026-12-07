# Labirinto do Ik

O jogo do tabuleiro de madeira com labirinto: incline e leve a bolinha de metal até o buraco dourado ★ sem cair nos outros buracos. É um web app (PWA): instala no iPhone pelo Safari → Compartilhar → **Adicionar à Tela de Início**, abre em tela cheia e funciona offline.

**Jogar:** https://hdbjogo.github.io/labirinto/

- **4 níveis, 10 fases cada** (40 fases). Dentro de cada nível, as fases vão liberando em ordem.
  - **Fácil:** labirintos pequenos, poucos buracos, linha-guia e números. Se cair, volta ao último número.
  - **Médio:** mais buracos no caminho, ainda com linha-guia e números.
  - **Difícil:** sem linha-guia. Se cair, volta ao começo.
  - **Mestre:** buracos maiores, até nas curvas. Sem guia.
- **Controles:**
  - **Celular:** inclinação pelo sensor (giroscópio/acelerômetro, evento `deviceorientation`). No iPhone, o Safari pede permissão no primeiro toque. **Nivelar** usa o jeito que você está segurando como "reto".
  - **Dedo:** arrastar, como se fosse um joystick (opção nos Ajustes).
  - **Computador:** arrastar com o mouse, setas ou W A S D.
  - **Controle de videogame:** analógico esquerdo ou direcional inclina, Start pausa, A/✕ aperta o botão principal das janelas.
- A borda dos buracos puxa a bolinha. Sons sintetizados (rolamento, batida, queda e chegada). Vibração no Android; no iPhone, toque leve só onde o Safari permitir.
- Recorde de tempo por fase, salvo no aparelho.

As fases são geradas por código com semente fixa (`levels.js`), então são sempre as mesmas. Cada uma passa por um teste que só aceita a fase se existir um caminho com folga, sem passar perto dos buracos.

Arquivos: `index.html` (visual e telas), `game.js` (controles, física, desenho, sons), `levels.js` (gerador e teste das fases), `sw.js` (offline; mude `CACHE` ao publicar mudanças), `manifest.webmanifest` + ícones.
