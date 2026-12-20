// The Fifth String · five relief prints. Coordinates in 1000ths of a page.
// The carved edges, off-register pulls, hatching and paper are made here.
// No external photographs, textures or type libraries.
const N = "#141a28", B = "#123b93", R = "#e7381c", Y = "#ffbe1d";
const P = "#f4e5c5", W = "#fff6dc", D = "#10141d", S = "#80bcb2";

function tools(g, random) {
  const fill = (color, d) => {
    g.fillStyle = color;
    g.fill(new Path2D(d), "evenodd");
  };
  const line = (color, width, d) => {
    g.strokeStyle = color;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = width;
    g.stroke(new Path2D(d));
  };
  const disc = (color, x, y, r, h = r, a = 0) => {
    g.beginPath();
    g.fillStyle = color;
    g.ellipse(x, y, r, h, a, 0, Math.PI * 2);
    g.fill();
  };
  function group(x, y, angle, draw) {
    g.save(); g.translate(x, y); g.rotate(angle); draw(); g.restore();
  }
  function clipped(d, draw) {
    g.save(); g.clip(new Path2D(d)); draw(); g.restore();
  }
  function rake(color, x1, y1, x2, y2, n, width, opacity = 0.55, dry = 0.6) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    group(x1, y1, Math.atan2(y2 - y1, x2 - x1), () => {
      for (let i = 0; i < n; i++) {
        const y = (random() - 0.5) * width, t = 0.27 + random() ** 3 * 2.65;
        const start = len * random() ** 2 * dry;
        const end = start + (len - start) * (1 - random() ** 2 * dry);
        g.globalAlpha = opacity * (0.13 + 0.87 * random());
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(start - random() * 16, y);
        g.quadraticCurveTo(len * 0.5, y + random() * 9 - 5, end + random() * 10, y + t);
        g.quadraticCurveTo(len * 0.55, y - random() * 3, start, y - t);
        g.fill();
      }
    });
  }
  function weave(d, a, scale, c1 = N, c2 = W) {
    clipped(d, () => group(500, 500, a, () => {
      for (let row = -Math.ceil(745 / scale); row < 745 / scale; row++) {
        for (let col = -Math.ceil(745 / scale); col < 745 / scale; col++) {
          const x = (col + (row % 2) / 2) * scale, y = row * scale * 1.5;
          const s = scale;
          g.fillStyle = (col + row) % 2 ? c1 : c2;
          g.beginPath(); g.moveTo(x, y);
          g.lineTo(x + 0.5*s, y + 0.6*s); g.lineTo(x + 0.51*s, y + 1.55*s);
          g.lineTo(x + 0.02*s, y + 2*s);
          g.closePath(); g.fill();
        }
      }
    }));
  }
  function verse(color, text, points, size, change, style = "italic") {
    const [x0,y0,x1,y1,x2,y2,x3,y3] = points;
    const x = (t, a, b, c, d) => (1-t)**3*a + 3*t*(1-t)**2*b + 3*t*t*(1-t)*c + t**3*d;
    const at = t => [x(t,x0,x1,x2,x3), x(t,y0,y1,y2,y3)];
    const lengths = [0];
    for (let i = 1; i <= 256; i++) {
      const a = at((i-1)/256), b = at(i/256);
      lengths.push(lengths.at(-1) + Math.hypot(b[0]-a[0], b[1]-a[1]));
    }
    const chars = [...text].map((char, i) => {
      const pt = size * (1 + change * Math.sin(2*Math.PI*i/text.length - 1.5));
      const font = style + " " + pt + "px Georgia, serif";
      g.font = font;
      return { char, font, width: g.measureText(char).width + size*0.042 };
    });
    const factor = lengths.at(-1) / chars.reduce((a,v) => a+v.width,0);
    let s=0, j=1;
    for (const { char, font, width } of chars) {
      const pos = s + width*factor*0.5;
      while (lengths[j] < pos) j++;
      const t = (j - 1 + (pos - lengths[j-1])/(lengths[j]-lengths[j-1])) / 256;
      const p = at(t), q = at(t+0.001);
      group(p[0], p[1], Math.atan2(q[1]-p[1], q[0]-p[0]), () => {
        g.scale(factor,1); g.font=font; g.textAlign="center"; g.fillStyle=color; g.fillText(char,0,0);
      });
      s += width*factor;
    }
  }
  return { fill, disc, line, group, rake, weave, clipped, verse };
}

// I. Two left feet. The offside arm ends in an open hand.
function walk({ fill, disc, line, rake, weave, clipped, verse }) {
  fill(P,"M0 0H1000V1000H0Z");
  fill(B,"M-8 -5L256 -8 82 487 5 800 -9 774Z");
  rake(N,245,-18,-36,741,156,68);
  fill(Y,"M264 -8L815 -11 700 262 300 342 160 286Z");
  disc(Y,442,249,250,240,-0.11);
  rake(R,748,48,589,421,75,73,0.42);
  rake(W,266,71,151,391,62,52);
  fill(B,"M1006 36Q792 348 689 611L593 880 852 991 1010 879Z");
  rake(N,993,105,656,881,160,155,0.65);
  fill(N,"M0 940L1005 790V1008H-6Z");
  rake(B,40,984,878,859,118,97);
  fill(Y,"M0 934L1002 782 997 804 0 953Z");
  // Back foot, then the front leg folding over the knee.
  fill(N,"M474 505Q552 537 519 615L469 741 316 900Q290 918 301 943L196 961 310 795 348 726 361 621Z");
  fill(B,"M386 630L493 590 430 741 279 908 242 930 352 730Z");
  rake(P,430,699,270,909,22,39,0.59);
  fill(R,"M341 505L513 482 508 579Q518 604 459 634L578 747 766 882 709 929Q541 828 420 744L322 638Q279 581 341 505Z");
  fill("#af261b","M451 640L414 655 493 734 705 905 692 918 455 775 329 643 319 574Z");
  rake(Y,396,665,689,886,69,72,0.65);
  fill(N,"M681 886L738 847Q780 862 765 883L828 868Q865 860 878 878L731 936Q717 939 681 886Z");
  line(W,5,"M680 891L726 941Q786 927 879 883L865 868 774 875");
  line(Y,5,"M310 904L298 947 201 966 231 927");
  // The arm goes through a field of paper.
  fill(N,"M523 354L598 372Q668 436 696 498Q783 517 834 449L848 421Q853 408 857 422L859 448 884 410Q899 396 892 416L884 435 910 419Q932 416 911 436L898 449 914 443Q931 445 907 459L864 476Q737 602 644 552L506 421Z");
  fill(B,"M613 426L667 516Q732 556 802 491Q676 598 643 531Z");
  line(Y,5,"M835 455L854 464M862 455L884 435");
  // Body / bridge.
  const coat="M313 563Q341 453 413 348Q437 298 493 294L562 314 630 388 583 434 534 405 524 539 448 579 410 578Z";
  fill(N,coat);
  fill(W,"M336 542Q392 421 422 368Q448 304 492 299L554 327 618 383 582 420 532 382 506 534 448 567Z");
  fill(B,"M468 338L414 553 507 535 525 423 526 379Z");
  fill(R,"M391 540L456 322 472 311 410 556Z M522 329L544 335 507 547 481 553Z");
  weave("M332 539L434 552 517 517 515 577 383 619 305 577Z",0.1,23);
  // Extended hand and thumb, holding just the end of a line.
  fill(N,"M424 350Q374 351 324 431L253 539 133 608Q86 613 92 630L114 634 67 656Q47 674 85 662L105 657 76 678Q64 692 94 679L117 669 97 689Q92 700 112 689L145 667 165 635Q301 601 326 571L439 423Z");
  fill(B,"M353 417L294 543 165 625 288 565 317 546 400 449Z");
  fill(W,"M417 349Q458 334 457 373L406 479 321 424Q359 353 417 349Z");
  rake(N,395,367,358,443,22,29);
  // The face is cut out of one black plate. The disk doubles as an ear.
  fill(N,"M451 312L505 233 571 260 542 343 493 375Z");
  const face="M466 210Q461 105 562 77Q654 51 693 123L690 169 725 213 679 225Q668 287 649 305Q615 329 567 302L498 278Z";
  fill(N,face);
  clipped(face,()=>{rake(B,484,79,591,297,172,130,0.89);rake(P,637,52,466,156,44,26);});
  disc(R,548,193,47,52,-0.43); line(N,6,"M530 190Q538 154 560 176T543 218");
  disc(R,650,159,35,40,0.3); disc(R,702,148,19,30,-0.09);
  line(R,10,"M525 187Q610 159 688 148");
  line(Y,5,"M675 246L631 253 665 255");
  line(N,3,"M473 128L403 97M476 118L443 72M468 149L365 130");
  line(R,3,"M118 637Q321 669 409 582T852 451");
  verse(N,"i tie a thread to my mouth",[214,374,210,139,310,38,487,42],34,0.47);
  verse(W,"it goes out walking",[685,767,799,720,795,618,976,540],49,0.43);
  rake(P,854,971,1050,928,31,65);
}


// II. A stair for the ear. The words descend in the direction of the light.
function stair({ fill, disc, line, rake, clipped, verse, weave, group }) {
  fill(R,"M-5 -5H1008V1008H-5Z");
  rake("#8e1b23",122,864,387,9,278,397,0.72);
  rake(Y,49,313,147,-90,63,75);
  const mask="M-6 890L157 776Q198 752 158 630L81 465Q51 138 355 83Q582 32 681 221L675 327 782 459 682 474 700 514 645 534 682 550 635 642Q615 708 562 695L409 649 470 949 0 954Z";
  fill(N,mask);
  clipped(mask,()=>{
    rake(B,271,16,68,994,432,296,0.88);
    rake(P,387,38,671,112,126,48,0.35);
    fill(B,"M458 208L637 124 705 390 823 450 682 474 578 521 508 491Z");
    rake(S,637,206,687,481,108,85);
  });
  fill(Y,"M478 301Q568 217 668 275Q597 375 478 301Z");
  disc(D,594,289,31,41,0.16); disc(W,602,269,6);
  line(N,7,"M481 294Q580 219 691 264");
  line(W,4,"M597 525L695 508");
  fill(P,"M607 577L478 576 517 674 390 666 405 777 280 771 267 885 119 899 94 1002H1002V637L852 749Z");
  fill(B,"M600 565L732 520 1005 695 1004 999 96 1006 196 935 267 904 415 854Z");
  const steps="M24 997L90 890 250 869 257 758 382 758 372 647 497 640 461 543 597 549 600 566 490 569 536 670 415 674 432 793 293 793 285 909 125 930 80 1004Z";
  fill(Y,steps); weave(steps,-0.1,16,R,N);
  fill(N,"M991 762L510 915 883 654Z");
  rake(P,956,646,612,856,76,112,0.62);
  // A pinna large enough to use as a room.
  const ear="M123 326C119 92 477 72 478 296C483 427 393 401 373 533C362 617 217 631 206 520Q186 452 156 440Q122 400 123 326Z";
  fill(P,ear);
  fill(R,"M155 290C190 125 424 111 453 288C468 404 351 418 348 518C351 576 252 612 231 517C185 415 142 431 155 290Z");
  fill(Y,"M260 533Q82 256 283 215C363 194 446 268 404 331Q361 402 300 422T260 533Z");
  fill(N,"M189 355Q164 261 240 224Q363 163 408 267C343 205 233 257 276 329Q302 374 352 322Q354 413 272 400Q209 388 189 355Z");
  disc(N,305,490,41,60,0.6);
  line(P,7,"M299 497Q263 543 270 491T227 377Q150 235 283 194");
  line(P,4,"M57 240Q11 168 93 117Q171 67 189 153");
  disc(Y,75,190,10);
  disc(B,865,188,83,83);
  group(865,188,-0.24,()=>{
    fill(W,"M-77 4Q4 -70 84 8Q-9 51 -77 4Z");
    disc(D,5,0,25,30);disc(Y,13,-10,6);
    line(N,5,"M-80 5L87 8");
  });
  rake(P,774,305,1010,213,44,55,0.54);
  verse(W,"there is a stair inside your ear",[377,60,602,1,788,133,778,414],37,0.46);
  verse(Y,"each step comes home alone",[451,971,809,885,839,802,969,799],48,0.46);
  line(Y,3,"M292 493Q473 205 827 335Q958 389 956 563T796 772");
  for (let i=0;i<5;i++) disc(W,756+i*36,615+i*8,4+i*2);
}

// III. The bow is the hinge between two profiles.
function interval({ fill, line, disc, rake, clipped, verse, weave, group }) {
  fill(Y,"M-5 -5H1006V1006H-5Z");
  disc(W,488,484,421,464,-0.38);
  fill(B,"M0 223L280 -5 789 -5 989 131 995 919 0 899Z");
  rake(Y,30,135,962,-37,78,104);
  rake(S,52,917,948,743,163,190,0.4);
  group(499,502,0.153,()=>{
    fill(P,"M-39 -537L30 -562 69 329 -36 334Z");
    fill(D,"M-32 -604L21 -518 25 324 -24 324Z");
    disc(R,-9,-434,63,48,0.35);
    disc(N,-16,-430,29);
    line(W,7,"M-3 -448Q17 -427 -3 -416L-21 -418");
    for (let i=0;i<4;i++) disc(N,i%2?42:-51,-401+i*29,20,12);
    const body="M-27 -312Q-76 -245 -150 -240Q-278 -226 -246 -85Q-233 -29 -187 -20C-102 14 -132 67 -197 99C-317 153 -296 334 -216 383Q-83 502 107 447Q315 411 285 218C266 101 132 120 146 25Q153 -21 236 -23Q274 -157 196 -219Q125 -262 39 -263Z";
    fill(P,body);
    clipped(body,()=>{
      fill(R,"M-18 -294L-16 536 260 437 354 324 475 -207Z");
      rake(Y,-209,305,406,-108,125,216,0.86);
      rake(B,-352,374,87,132,152,165,0.68);
      rake(N,-78,531,158,308,72,95,0.38);
    });
    line(D,6,body);
    for(let i=0;i<2;i++)group(i?90:-110,56,-0.22,()=>{
      line(i?P:N,11,"M22 -65C42 -111 54 -30 14 -26C-26 -11 23 81 -19 93Q-60 100 -31 57");
      disc(i?P:N,20,-67,13);disc(i?P:N,-28,65,12);
    });
    fill(N,"M-47 137L58 136 16 467 -9 470Z");
    for (let x of [-21,-7,7,21]) line(W,2.8,"M"+x+" -374L"+(x*1.85)+" 154");
  });
  const left="M-7 -6L172 -5Q320 57 372 236L352 378 443 462 354 484 370 525 330 539 364 555 331 609Q306 662 164 633L229 1067 -6 1022Z";
  const right="M1007 -6L874 -5Q685 57 675 313L577 438 661 477 634 502 670 524 641 552Q670 689 835 610L753 1050H1020Z";
  fill(N,left);fill(D,right);
  clipped(left,()=>{rake(B,281,-55,-10,817,318,204,0.79);rake(Y,52,739,335,899,94,103);});
  clipped(right,()=>{rake(R,1046,992,782,340,258,192,0.67);rake(B,639,358,1052,224,183,133,0.67);});
  fill(Y,"M65 324Q209 390 329 293Q224 468 65 324Z");
  line(Y,12,"M143 361L126 392M204 361L200 416M257 347L276 381");
  fill(P,"M690 323Q794 225 925 300Q778 402 690 323Z");
  disc(B,783,313,46,44);disc(N,777,316,28);disc(Y,764,298,11);
  line(Y,4,"M695 299Q796 203 935 282");
  line(R,7,"M342 538L246 531 326 549"); line(P,6,"M659 518L744 530 703 536");
  const bow="M-13 797L913 352 959 363 41 840Z";
  fill(W,bow); weave(bow,-0.45,24,D,Y); line(R,8,"M-5 797L920 355");
  line(P,4,"M44 851L967 371");
  verse(P,"when you turn the corner",[49,719,77,397,35,131,285,93],35,0.42);
  verse(Y,"i feel it here",[802,951,988,841,849,613,967,536],48,0.51);
}


// IV. The gap takes up the whole measure.
function split({ fill, line, disc, rake, verse, group, weave }) {
  fill(P,"M-5 -5H1006V1006H-5Z");
  fill(B,"M-8 -6H486Q705 431 298 1005H-8Z");
  fill(R,"M1004 -12H764Q921 469 432 1026H1017Z");
  const swash="M317 -29Q802 428 212 1080L387 1039Q949 304 624 -24Z";
  fill(Y,swash);
  rake(N,97,41,275,347,171,306,0.89);
  rake(S,276,167,-41,922,239,219,0.55);
  rake(R,-35,943,338,476,156,142,0.71);
  rake(W,489,82,583,439,173,53,0.71);
  rake(B,955,21,697,947,304,179,0.9);
  rake(Y,982,294,759,728,238,119,0.94);
  rake(N,892,627,434,1019,188,124,0.95);
  rake(Y,199,884,525,607,62,48,0.69);
  for(let i=0;i<7;i++){
    group(506,472,0.18-i*0.086,()=>{
      const h=430+i*83;
      line(i%2?P:N,i%3===0?5:2,"M-530 "+(-h+433)+"Q-30 "+(-h-41)+" 548 "+(h-238));
    });
  }
  const gap="M-10 585L430 364 456 618 248 621 206 736 -13 815Z M670 360L1019 113 1011 474 644 606Z";
  fill(D,gap); weave(gap,-0.32,29,P,B);
  disc(Y,904,140,56);disc(N,932,154,34);
  line(W,7,"M755 50L831 96M769 87L811 122");
  line(D,5,"M380 1014Q812 345 580 -35");
  verse(P,"i said my",[27,290,148,400,230,268,411,168],86,0.48);
  verse(W,"you heard your",[527,975,795,814,977,771,915,521],72,0.33);
  verse(N,"the thread said neither",[378,981,667,508,713,260,578,21],38,0.58);
  disc(D,520,502,29);disc(P,537,485,17);
  line(N,4,"M497 519L462 555");
}

// V. A hand passes a note through the hole in the bridge.
function hand({ fill, line, disc, rake, verse, clipped, weave }) {
  fill(N,"M-8 -7H1003V1010H-7Z");
  fill(B,"M-7 326L634 -8H995L874 706 365 1003H-4Z");
  rake(D,572,-53,-13,354,178,160);
  rake(S,-5,651,766,105,209,140,0.62);
  rake(N,-3,851,986,479,243,337);
  disc(W,625,433,329,326);
  disc(Y,657,435,301,285,0.1);
  disc(B,722,409,236,258);
  rake(P,357,676,765,784,69,31,0.72);
  fill(R,"M-4 1002L43 820 253 648 1001 803 1000 1001Z");
  rake(Y,168,908,875,1021,206,123,0.88);
  rake(B,1043,847,127,1085,167,133,0.76);
  const arm="M-6 228L254 355 385 359 499 289Q575 208 613 249Q626 265 591 279L530 326 595 346 793 285Q862 264 853 302Q846 322 692 386L794 394Q849 425 797 445L682 448 745 477Q777 502 733 521L632 511 573 491Q472 624 284 512L-4 470Z";
  fill(P,arm);
  clipped(arm,()=>{
    rake(R,-54,272,351,460,193,176,0.91);
    rake(Y,179,361,568,504,107,196,0.61);
    rake(N,492,589,749,452,58,54);
    fill(N,"M784 310Q825 274 848 298L805 314Z");
    line(N,4,"M575 418Q616 396 695 389M573 461L699 450M422 535Q363 404 515 367");
  });
  const sleeve="M-7 152L323 348 267 561 -3 512Z";
  fill(R,sleeve);weave(sleeve,0.28,45,P,N);
  line(W,7,"M307 353L263 549");
  // Pulling on a point in the air.
  line(R,9,"M381 -96L796 318 445 1051");
  disc(N,787,319,18); disc(R,788,319,11);
  for (let i=0;i<4;i++) line(W,2+i*0.4,"M"+(114+i*62)+" -9L787 319 "+(385+i*77)+" 1012");
  disc(P,711,625,42);disc(R,704,628,27);disc(D,696,635,13);
  verse(Y,"i open my hand",[25,116,173,170,266,82,452,41],49,0.53);
  verse(W,"and my mouth goes on ahead",[64,859,311,673,514,800,901,887],53,0.42);
}

// A torn edge a few pixels wide, particulate dropout and a slow roller streak.
// Resample a local, freshly drawn canvas once at the press, never during play.
function print(canvas, page, side = 1440) {
  canvas.width = side; canvas.height = side;
  let state = 71869 + page * 2167;
  const rand = () => ((state = (Math.imul(state, 1664525)+1013904223) >>> 0) / 4294967296);
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.setTransform(side/1000,0,0,side/1000,0,0);
  [walk, stair, interval, split, hand][page](tools(g,rand));
  const im = g.getImageData(0,0,side,side);
  const src = im.data, out = g.createImageData(side,side);
  const clamp = n => Math.max(0,Math.min(side-1,Math.round(n)));
  let slip = 0;
  for (let y=0;y<side;y++) {
    slip = slip*0.92 + (rand()-0.5)*0.5;
    const roller = 0.5*Math.sin(y*0.77) + Math.sin(y*0.093) + 0.4*Math.sin(y*0.021);
    for (let x=0;x<side;x++) {
      const i=4*(y*side+x), z=side/1000;
      const scuff = rand()**7;
      const dx = (rand()-0.5)*(1.23+4*scuff)+slip+Math.sin(x*0.038-y*.013)*0.55;
      const dy = (rand()-0.5)*(1.18+3*scuff)+roller*0.22;
      const j=4*(clamp(y+dy*z)*side+clamp(x+dx*z));
      const h=4*(clamp(y+(dy-1.7)*z)*side+clamp(x+(dx+3.8)*z));
      const grain = 19*(rand()+rand()-1)+roller*2+Math.sin(0.83*x+y*0.012)*1.8;
      const speck = rand()**43 * (0.43+0.25*Math.sin(x*.021-y*.006));
      for (let k=0;k<3;k++) {
        const m = k === 0 ? 0.25 : 0.08;
        const pulled = src[j+k]*(1-m) + src[h+k]*m;
        out.data[i+k] = pulled + grain + ([248,232,201][k]-pulled)*speck;
      }
      out.data[i+3] = 255;
    }
  }
  g.putImageData(out,0,0);
}

module.exports = { print };
