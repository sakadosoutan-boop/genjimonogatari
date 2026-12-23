/* しおりに指紋を添え始める前の版（dc660ae）の、段ごとの節の指紋の並び。古いしおり「段id#番号」を、いまの節に読み替えるために使う（src/js/saves.js）。
 * tools/old-marks.cjs が作る。帖データを直しても、作り直さない（古い版の番号のままであることに意味がある）。 */
(function (root) {
  var G = root.GENJI = root.GENJI || {};
  G.oldMarks = {
    "kiritsubo": {
    "k0": "xx34l jewfa gc01v zeaks m1z7n 4gmzb ga5ksg1nmo 5efaj 5n9u0 hbgcs72e3z aixhh 7617v uhxnnwng16 o5ros 89rah wkfcq nvax5 f7rsd ctvmq gmygb mba30 ecfhk urtqv ze78r wd2cx wxepj l2k7lcceo6 ixwnc rm5276c8ey 9j0f4u51ox 753dshv0rj m8bet 583wh kj6gi s22or okb285mj46 c79yu cel9p si5gs",
    "k1": "pbqxe h03g9 vuy1d y9nnx5uxus toa1zlgk4n udzws c5rmw abm1o 457hi y9lc8 2aqat 687m5egh3r rhtc0sapvl byivq r9g7r cel9p ze78r o88bh 6onraponbt xeoe5 zhi57 x6xkno8xqa pzgwg szq2w tmb8j z84kd w8lybnjvkj ylhme56486 k1nlayaekk f3pz1 1jubj",
    "k2": "weeue uyiqs 8htqq 6yyv3 mi6sezelxu 563cd svdiffnjz8 ucmyz6g8il hyvbu ea9the05de cel9p ze78r afey6 r1giv lvdio exsvvegh3r hwvm7zdahv l4ww4 pzgwg t6qrd bdome wngl3 gcrlus8hi3 52ink t4er083l68 v4il3 yi8h85dn99 a0jg9 gpyhr psojo16y6p fuovs 10ap0 57l8d",
    "k3": "ad3op ghwko tzn55 ro7pk ic3ka8wqtx etcysorn75 cel9p uqw93 bqxbo norhv 2o4gu2kxnf iangqr136q cvg1yq8n1y xpjyw 15pi6 c5rmw ef8hu 7p9ef fex7m728mg eajdvec7ah 5q1ry 3445ii6vje b5b75 2y1wu uqw93 bonhy mu9puohp99 cel9p 58wjo",
    "k4": "krw4g j4iqz sq9vr rv9jassvhg ikz8ygknps h6i48 cel9p ctvmq 61f82 hr3lhg9lmt r1j58 84i5s ouz6xi76tj gt0xderxsz r63t7 ldcs4 7rtrh yzvzj pvdpq 7rtrh i7y14rh11z 0qa9gi76tj x7aqa uqw93 x1otp xh0m9 cvrg6 a6d4euwc2r fk1ea 3va9fcv6z7 76wf9 u2fca padup xou27 cel9p",
    "k5": "n7diu ascs1 xhlqr reogh z1vc9 qesx4 h3vu6 qabz5qry5j 3imvx yibqo cel9p tuhuv 1m3fz xacpnqfr3n a9wvuzzvwf 1mtrd ni01s ny8q7 qlnlr l8wf9 epyrxuajgc xoiq7 ohbmu hgt4p r68ci pwwgngxotk 96wvv00cpe g17fe nj07c q6kdm 9lrcq gt3wv c7ywn hpt4o yaqob 7e55f 1g0in 1y757 1qxud0wd79 vzxuiruaot 3cav034kt6 7h7fq 0z4f4",
    "k6": "f8rlw f20j6 dow3e o0ppp l0kja1inar rgeto jpesy lswhm myh6m 2u6ql2v3pt lf7wl z8ftk 59lq6 r5fyfji4d2 bfm7m v8qvv l0kdh 7jrfz hb32ytyb0o vetlk forej 8e761 f7opy vmcsaqneqc bli54 cmjb1 owhky 5nw6ohgnqc lu7e5nn21x ll3u3 9bcl7mxn3n 6m0t2 vkpj2 bdvwh l3z2e"
    },
    "wakamurasaki": {
    "w0": "bhvlm 3jjtq ck4hi 6bo7z 1yq7l 513qe 6vl57 f9es1 liae4 q4kzz 83wex owhky rqkto qd67n721nv wzprq1rwyw u323p3e61v v6q6jms7w8 vwgl2 gq3cy 5gld9 hcxy6 z6cs9 s0g9i6h86v 426vf 7l6z6",
    "w1": "k7hdl lk60i loh68 rgjtoa0mk9 n0in7 mwcx4omkgq 5w2a1 7gm5h j52vl 116vceipx2 3mr0t z1joj tl9xaagjh2 bx974 ho1vu h8ped tnn0j qzykn b5o5p 48est u20eq 5ojp3 bt1mt ox0ml9pr63 2kis3hmzad lwuw3 kufvs guwr8 5uw66 einrr nnl65 sk8dh wigip l2wuteo7bp ejg04 g0cs5",
    "w2": "amyuv mh3ia xmlos 9is0o 987a6yi8hr nnoxjy06hw xkxng u1x94 o9j63tgwdg oszgj tmr8ui1ym1 th5629qhr3 zuvcy obewe m7i33 t8rli 6clye iefhc d9vao75vta rluo3 xcmihyk3k0 1fuxleaoz8 9uh1x h33v5 brdyo dm6fm hmhppe1wr0 ipw1a g1n7oiqs2z fvnz0 cchwf",
    "w3": "cqn76 18wuc gsgi0 ppvsx bs0ye eigur 5dpwecxfoe lve49np3hg 693ovqb2av pv9nz 136yp ncfib 8sompmcjb7 o4bon dzlypifjye 3ta4u kaycp rmses kfesae7ip1 fx0dw oidjx iq7qjnp3hg dsvtt rl7qd 2ukeq fwsve rpmnjm0nq7 jx88v bfsoz zefql 2074l2c9e1 zj5n8 9jf8x r6m7z zewbl vjciy 86c7m miznx u3673noi48 nzuox",
    "w4": "ir9pu 0ecvb 8oc9n l7rzh ba0rj1oozr gfak4 itzkp9niy1 3kmg1 842lce1gvd m3zkg plolh rli7krz9i4 3wfmt wezry lz9iu 5f6dw1ddkl hvvs8xgax8 twtxu 8ebas 50tgk x5r7pwtm1z fytgz 8wu3o7fo6v n1llq",
    "w5": "gb4l2 0l2yo ie3d3 2upplq5391 sl5bz yre19srmhe 3qon6 n3mfybu1kl 5z7s0 vwf67 zy0ux tiv2ij5n25 q6v62 dm4wk 9nxmj 1k82d 0e92khopru vi6n1 7toucp1dfg r7pnt6hcxi pyf5y uhoy2 miznx gwqwm5gr8p 0p9vhxgrmt oqgf9et5bv 9xmjw x2fcc f0ntl",
    "w6": "5hflo 62r3m g5y3w 3gudb o5djc 7kdz5 xmfck pdqh0 l7zsc b0irerreo7 ol8uk f0158 qyhsez3rsb ru1sn sqcvm 700ys fskx0 3732cnkf75 b4jfd hp0vvs8e6w hug3o qiheb jrjg7 lovzosice5 tjrbf owfn7 rav04 71ir0 hfswk nxx6w g8kij mm815 h98v0 v5i13 b7d5v ssd02 vxpd7ywzs5 y14n8 5jvbo mfxci"
    }
    };
})(typeof window !== 'undefined' ? window : globalThis);
