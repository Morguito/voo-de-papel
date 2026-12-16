# Voo de Papel — protótipo 01

**O teste do vento.** Uma página instalável para descobrir, com o celular na mão, se inclinar o aparelho para guiar um avião de papel é gostoso o bastante para virar jogo.

> **Abra no celular:** https://morguito.github.io/voo-de-papel/
> No Chrome do Android, use o menu **⋮ → Instalar app** (ou **Adicionar à tela inicial**) para jogar em tela cheia, na vertical.

## O que é este teste

Um voo curto e sem fim, feito para ser sentido antes de ser polido:

- avião de papel geométrico, em um único cenário de primeira luz (cantos de papel, montanhas, névoa e um sol baixo);
- avanço automático e **um único eixo de controle**: inclinar o celular para a esquerda/direita;
- rochas pontiagudas que chegam do horizonte; se o papel encostar, ele amassa e você tenta de novo;
- neutro aprendido em 3 segundos antes do voo, com recálculo disponível na pausa;
- fallback de toque e teclado (setas ← →) para quando não há sensor;
- som sintetizado na hora: vento, sininhos ao passar pelas pedras e um amassado ao colidir.

**Ainda não é o jogo:** não há outros modelos de avião, outras paisagens, bolinha, barquinho, loja, contas, anúncios nem backend. A arte é a direção inicial, não a final.

## Como testar no S21

1. Abra o link no **Chrome** do celular (ele já está em HTTPS).
2. Se quiser, instale pela opção do menu e abra pelo ícone na tela inicial.
3. Toque em **Começar o voo**. Na contagem, segure o celular do jeito que pretende jogar (sentado, em pé, uma ou duas mãos — só precisa ser confortável).
4. Incline para os lados. O avião deve acompanhar o gesto e voltar ao centro quando o celular voltar à posição calibrada.
5. Se a direção parecer invertida, pause (o botão de pausa fica no alto à direita) → **Ajustes do voo** → **Inverter os lados**. Em **Sensibilidade**, há três níveis: Suave, Equilibrada e Ágil. Se o celular sair da posição calibrada, use **Recalibrar o neutro**.
6. Se o sensor não responder, toque em **Ajustes do voo → Diagnóstico do sensor** e guarde o que aparece na tela.

Depois de um ou dois minutos, estas são as perguntas que importam:

1. Quando você inclinou, o avião foi para o lado que você esperava? O gesto pareceu natural?
2. A mão, o braço, o pescoço ou os olhos cansaram? Em quanto tempo?
3. Você conseguiu desviar das pedras sem pensar muito? Em que momento começou a ficar difícil?
4. Você quis jogar mais uma vez? Por quê?

## O que está verificado (e o que não está)

Verificado automaticamente em navegador com viewport de celular:

- fluxo completo: início → contagem com neutro de 5,4° → voo → inclinação para os dois lados → pausa → ajustes → colisão → amasso → tentar de novo;
- fallback sem sensor (teclado) e manifest/service worker/ícones de PWA;
- telas de 320×568 a 393×852 sem cortes nem rolagem horizontal;
- 35 verificações de fumaça, zero erros de página; ~75 fps no Edge headless (referência de laço, não medição do aparelho).

**Não verificado:** o acelerômetro físico de um Samsung S21 real, a sensação de inclinação com a mão, o volume percebido do som e o comportamento do Chrome Android instalado. Isso é exatamente o que o teste com você precisa responder. Os testes usam eventos `deviceorientation` sintéticos.

## Rodar localmente

Requer Node.js (testado com v26) e Microsoft Edge para os testes de navegador.

```bash
npm install
npm run serve          # http://localhost:4173/
npm run test:smoke     # precisa do servidor rodando acima
node tests/layout.mjs  # tamanhos de tela
node tests/visuals.mjs # capturas de revisão
npm run icons          # regera PNGs a partir dos SVGs
npm run qr             # gera o QR code do link publicado
```

- O servidor local é HTTP. Em `http://localhost` o navegador considera o contexto seguro; em `http://192.168.x.x` no celular, o sensor não é liberado — nesse caso o protótipo cairá no modo toque. Para testar sensor em rede local é preciso HTTPS (túnel ou a publicação no GitHub Pages).
- `?debug=1` expõe `window.__voo` para inspeção no console; o link normal não expõe nada.
- Os testes usam `EDGE_PATH` (opcional) para localizar o Edge.

## Estrutura

```
index.html               marcação, telas e textos
css/style.css            direção visual, tipografia (self-hosted) e estados
js/game.js               estados, sensor, calibração, voo, pausa, ajustes, som
js/scenery.js            Canvas 2D: céu, serras, névoa, rochas, pinheiros, avião, amasso
js/audio.js              WebAudio: vento filtrado, sinos e ruído do amassado
manifest.webmanifest     PWA instalável, retrato, tela cheia
sw.js                    cache rede-primeiro para funcionar offline
assets/fonts/            Cormorant Garamond e Manrope (SIL OFL, licenças incluídas)
assets/icons/            ícone SVG + PNGs 192, 512 e maskable
tools/                   servidor estático, ícones, QR
tests/                   fumaça (Playwright), layout e capturas
shots/                   capturas e relatórios locais (fora do Git)
```

## Decisões de projeto (para não se perder depois)

- **Um eixo, nos trilhos.** O avanço é automático; o tilt controla só o leme lateral. É o corte mais econômico que ainda parece voo. Profundidade (subir/descer) e física de planeio ficam para depois do teste.
- **A calibração é parte do controle.** O neutro é a mediana de ~3 s de leituras de `gamma` na posição em que a pessoa segurou o celular. O gesto tem zona morta de 2,2° e filtro passa-baixa; o avião inclina antes de deslizar.
- **A colisão é generosa.** A largura de colisão é menor que a silhueta para evitar frustração; se o teste mostrar que está fácil demais, endurecemos.
- **Falha poética e rápida.** O amasso dura 0,56 s; o botão de tentar de novo começa outro voo em menos de 2 s, sem nova contagem (a calibração é mantida).
- **Som é extra.** Se o AudioContext não existir ou for bloqueado, o jogo segue sem erro.
- **Sem backend.** Nada é enviado para lugar nenhum. Os ajustes ficam no `localStorage` do próprio aparelho. Nenhum cookie, analytics ou conta.
- **Privacidade.** O acelerômetro/orientação é lido só localmente para o controle; o diagnóstico mostra os valores na tela, mas não os transmite nem os guarda.
- **PWA antes de APK.** A mesma base web pode virar app Android depois (Capacitor/TWA) ou o protótipo pode migrar para Godot, se a direção 3D justificar. O aprendizado sobre o tilt vem antes da escolha final de engine.

## Publicação

O site é estático e vive no GitHub Pages, branch `main`, pasta raiz. `.nojekyll` evita o processamento Jekyll. Ao publicar mudanças, suba também a constante `VERSION` em `sw.js` para que quem já instalou receba os arquivos novos (a estratégia é rede-primeiro; o cache é só a rede de segurança).

## Créditos e licenças

- Fontes: Cormorant Garamond (Christian Thalmann / Catharsis Fonts) e Manrope (Mikhail Sharanda), distribuídas pela Fontsource sob SIL Open Font License; textos das licenças em `assets/fonts/`.
- Cenário, avião, rochas, ícone e sons: gerados por código neste projeto; nenhuma imagem ou trilha de terceiros.
- O nome “Voo de Papel” é um título de trabalho do protótipo.
