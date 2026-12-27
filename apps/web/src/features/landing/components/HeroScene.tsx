/** The two halves of the desk scene pressed into the hero background. Decoration only. */
export function HeroScene() {
  return (
    <div aria-hidden="true" className="scene">
      <svg viewBox="0 0 520 620" className="scene-left">
        <path className="scene-line" strokeDasharray="1 11" d="M-20 590 C90 600 130 520 110 440 C92 360 100 250 220 236 C320 224 360 170 330 140 C300 112 268 150 300 176 C340 208 400 160 440 124" />
        <g>
          <path d="M20 60 V214 H150 Z" />
          <path className="scene-hole" d="M46 132 V188 H94 Z" />
          <path className="scene-line" d="M20 90 H31 M20 114 H31 M20 138 H31 M20 162 H31 M20 186 H31" />
        </g>
        <g className="scene-glide">
          <path d="M510 60 L444 114 L447 146 L460 127 Z" />
          <path d="M510 60 L403 96 L444 114 Z" />
          <path d="M510 60 L444 114 L484 136 Z" />
        </g>
        <g>
          <path d="M146 312 V412 C184 400 222 403 246 420 C270 403 308 400 346 412 V312 Z" />
          <path d="M246 310 C222 287 184 287 158 298 V394 C184 385 222 388 246 407 Z" />
          <path d="M246 310 C270 287 308 287 334 298 V394 C308 385 270 388 246 407 Z" />
          <path className="scene-line" d="M178 322 C194 317 212 320 226 329 M178 344 C194 339 212 342 226 351 M178 366 C190 362 200 363 210 367 M266 329 C280 320 298 317 314 322 M266 351 C280 342 298 339 314 344" />
          <path className="scene-page" d="M246 310 C270 287 308 287 334 298 V394 C308 385 270 388 246 407 Z" />
        </g>
        <path className="scene-line scene-write" pathLength={1} d="M350 494 C358 476 368 476 370 490 C372 504 384 502 388 486 C392 474 402 476 404 490 C406 504 418 502 422 488 C426 476 436 478 438 490 C440 502 450 500 456 490" />
        <g className="scene-pencil">
          <path d="M352 490 L358 468 L372 480 Z" />
          <path d="M358 468 L412 402 L426 414 L372 480 Z" />
          <path d="M412 402 L420 392 C426 386 440 398 434 404 L426 414 Z" />
        </g>
      </svg>

      <svg viewBox="0 0 520 620" className="scene-right">
        <path className="scene-line" d="M148 178 C156 236 206 214 196 180 C186 150 156 190 184 232 C214 278 196 330 176 372 C160 408 206 470 268 446 C350 414 380 540 540 520" />
        <g className="scene-nod">
          <path className="scene-line" strokeWidth={20} d="M42 134 V112 A53 53 0 0 1 148 112 V134" />
          <path className="scene-line scene-band" d="M42 134 V112 A53 53 0 0 1 148 112 V134" />
          <rect x="24" y="122" width="36" height="60" rx="17" />
          <rect x="130" y="122" width="36" height="60" rx="17" />
        </g>
        <g transform="rotate(10 300 280)">
          <rect x="240" y="196" width="124" height="166" rx="22" />
          <rect className="scene-hole" x="256" y="214" width="92" height="42" rx="9" />
          <text x="339" y="246" textAnchor="end" fontSize="31" fontWeight="700">
            5.00
          </text>
          {[268, 302, 336].map((x) => [280, 308, 336].map((y) => <circle key={`${x}-${y}`} className="scene-hole" cx={x} cy={y} r="9" />))}
        </g>
        <g>
          <path className="scene-line scene-steam" d="M84 392 C72 380 96 371 84 357 M114 392 C102 380 126 371 114 357" />
          <path className="scene-line" strokeWidth={14} d="M142 428 H154 C180 428 180 472 154 472 H140" />
          <path className="scene-line scene-band" d="M142 428 H154 C180 428 180 472 154 472 H140" />
          <path d="M50 406 H146 V474 C146 490 136 500 122 500 H74 C60 500 50 490 50 474 Z" />
          <path className="scene-line" d="M50 432 H146 M50 458 H146" />
        </g>
        <g>
          <path d="M412 104 C396 92 412 66 432 78 Z M488 104 C504 92 488 66 468 78 Z" />
          <circle cx="450" cy="130" r="50" />
          <circle className="scene-hole" cx="450" cy="130" r="37" />
          <path className="scene-line" d="M450 130 L468 138" />
          <path className="scene-line scene-hand" d="M450 130 V104" />
        </g>
      </svg>
    </div>
  );
}
