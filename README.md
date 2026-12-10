# Labirinto do Ik

O jogo do tabuleiro de madeira com labirinto: incline e leve a bolinha de metal até o buraco dourado ★ sem cair nos outros buracos. É um web app (PWA): instala no iPhone pelo Safari → Compartilhar → **Adicionar à Tela de Início**, abre em tela cheia e funciona offline.

**Jogar:** https://hdbjogo.github.io/labirinto/

- **4 níveis, 10 fases cada** (40 fases). Dentro de cada nível, as fases vão liberando em ordem.
  - **Fácil:** labirintos pequenos, poucos buracos.
  - **Médio:** mais buracos no caminho.
  - **Difícil:** labirintos maiores, cheios de buracos.
  - **Mestre:** buracos maiores, até nas curvas.
  - Só caminhos e buracos na tela, sem linha-guia. Se cair, volta ao começo.
  - Os buracos ficam no trajeto (encostados na parede dos corredores), logo depois das curvas onde o corredor continua reto e nos becos sem saída.
- **Modos de jogo** (escolha no menu):
  - **Clássico:** caiu, volta ao começo.
  - **🌀 Buraco maluco:** caiu, a bolinha sai arremessada por outro buraco qualquer, para um lado qualquer.
- **Pontos e recordes:** 1000 pontos chegando no tempo de referência da fase (0,5 s por casa do caminho), até 2000 se for mais rápido; as penalidades entram como tempo extra: cada batida na parede ✦ soma 10% do tempo de referência e cada queda ●, 30%. Os 10 melhores de cada fase, por modo, ficam salvos no aparelho (🏆 na tela de fases). O nome vai nos Ajustes. Estrelas por fase: ★★★ a partir de 1000 pontos, ★★ a partir de 750, ★ a partir de 500.
- **Controles:**
  - **Celular:** inclinação pelo sensor (giroscópio/acelerômetro, evento `deviceorientation`). No iPhone, o Safari pede permissão no primeiro toque. **Nivelar** usa o jeito que você está segurando como "reto".
  - **Dedo:** arrastar, como se fosse um joystick (opção nos Ajustes).
  - **Computador:** arrastar com o mouse, setas ou W A S D.
  - **Controle de videogame:** analógico esquerdo ou direcional inclina, Start pausa, A/✕ aperta o botão principal das janelas.
- A borda dos buracos puxa a bolinha. Rolamento e batidas usam gravações reais em `sons/`, e o som muda com a combinação escolhida: material da bolinha (metal, madeira, vidro) × chão (madeira, papelão, cascalho, pedra) para rolar e × parede (madeira, papelão, sebe, pedra) para bater. Metal na madeira são recortes de "rolling ball wood floor various", de **twinpix**, com 3 loops por velocidade e 3 batidas por força; as outras combinações têm um loop (`rolar-<bola>-<chão>.wav`) e uma batida (`bater-<bola>-<parede>.wav`), variados no tom. Todas as gravações são do Freesound, licença CC0, de: twinpix, LiezelDippenaar, JuandreSound, beskhu, Oldome, Rinaldobowles56, thisusernameis, BenDrain, j1987, PorkMuncher, KaleidacousticsAudio, patchytherat, SirBagel, worthahep88, danielpodlovics. Obrigado! Queda e chegada são sintetizadas. Vibração no Android; no iPhone, toque leve só onde o Safari permitir.
- **Temas** (Ajustes → Tabuleiro e Bolinha): Clássico, Bordo (madeira clara), Papelão, Jardim (sebe e cascalho) e Pedra. Bolinhas: clássica, cromo, grafite, prata martelada, madeira e cristal (com efeito de lente). "Auto" usa a bolinha do tabuleiro.
  - Texturas e bolinhas renderizadas no Blender por `blender/temas.py` (texturas emendáveis, vistas de cima). Para gerar de novo: `flatpak run org.blender.Blender -b --python "$PWD/blender/temas.py"` (ou só alguns: `-- jardim cristal`).
  - As bolinhas de madeira e prata martelada **giram** de verdade ao rolar: o Blender exporta a textura aberta (`*-tex.jpg`, como um mapa-múndi) e as camadas de luz/brilho paradas; o jogo monta a esfera a cada quadro. Cromo, grafite e cristal são lisas (o reflexo não gira nem na vida real).
  - Cromo, grafite, prata e o brilho do cristal **refletem o tabuleiro em volta**: para cada ponto da bolinha o jogo segue o raio refletido e mostra a parede ou o chão em que ele bate; o que passa por cima das paredes mostra o teto (render do Blender).

As fases são geradas por código com semente fixa (`levels.js`), então são sempre as mesmas. Cada uma passa por um teste que só aceita a fase se existir um caminho com folga, sem passar perto dos buracos.

Arquivos: `index.html` (visual e telas), `game.js` (controles, física, desenho, sons), `levels.js` (gerador e teste das fases), `sw.js` (offline; mude `CACHE` ao publicar mudanças), `temas/` e `bolas/` (imagens dos temas), `manifest.webmanifest` + ícones.
