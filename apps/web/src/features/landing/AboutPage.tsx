import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { ScrollReveal } from '../../components/ScrollReveal';
import { FileSorter } from './components/FileSorter';
import { PilotWall } from './components/PilotWall';
import { Principles } from './components/Principles';

export function AboutPage() {
  return (
    <>
      <section className="relative isolate overflow-hidden bg-oat">
        <svg aria-hidden="true" viewBox="0 0 1440 640" preserveAspectRatio="xMidYMid slice" className="pressed">
          <path d="M1010 40 H1390 A44 44 0 0 1 1434 84 V250 A44 44 0 0 1 1390 294 H1130 L1070 346 V294 H1010 A44 44 0 0 1 966 250 V84 A44 44 0 0 1 1010 40 Z" />
          <path d="M770 360 H1090 A40 40 0 0 1 1130 400 V530 A40 40 0 0 1 1090 570 H1080 V622 L1016 570 H770 A40 40 0 0 1 730 530 V400 A40 40 0 0 1 770 360 Z" />
          <path className="pressed-line" d="M-10 560 C120 640 240 470 330 540 C400 596 330 650 290 600 C250 540 460 520 640 600" strokeDasharray="1 12" />
        </svg>
        <div className="page relative grid items-center gap-x-12 gap-y-12 pb-28 pt-12 lg:grid-cols-2 lg:pb-32 lg:pt-20">
          <div>
            <h1 className="t-page text-oxblood rise-in">
              <span className="block">Less hunting for files.</span> <span className="block">More actual reading.</span>
            </h1>
            <p className="t-lead mt-5 max-w-[48ch] rise-in" style={{ animationDelay: '80ms' }}>
              AcadHub started from a simple truth: motivated students lose momentum chasing scattered PDFs across group chats, guessing
              which past questions match their syllabus, and studying alone on unreliable networks.
            </p>
            <Link to="/auth/signup" className="btn btn-primary mt-8 rise-in" style={{ animationDelay: '160ms' }}>
              Get started free
            </Link>
          </div>
          <div className="rise-in" style={{ animationDelay: '240ms' }}>
            <FileSorter />
          </div>
        </div>
      </section>

      <section className="slab slab-tall slab-lift bg-body" aria-labelledby="principles-heading">
        <div className="page">
          <ScrollReveal effect="stagger" className="mx-auto max-w-2xl text-center">
            <h2 id="principles-heading" className="t-title">
              Four rules we build by
            </h2>
            <p className="t-lead mx-auto mt-4">They decide what goes into AcadHub, and what stays out.</p>
          </ScrollReveal>
          <div className="mt-10 lg:mt-14">
            <Principles />
          </div>
        </div>
      </section>

      <section className="slab slab-tall bg-white">
        <div className="page grid items-center gap-x-8 gap-y-10 lg:grid-cols-12">
          <ScrollReveal effect="stagger" className="lg:col-span-5">
            <h2 className="t-title">Starting small, on purpose</h2>
            <p className="t-lead mt-4 max-w-[44ch]">
              We are building a better study home for university students everywhere. Our opening pilot is deliberately LASU Computer
              Science, Full-Time and Part-Time, so course coverage is complete before we expand.
            </p>
            <Link to="/courses" className="link-arrow mt-4">
              See every course <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </ScrollReveal>
          <ScrollReveal effect="side" className="lg:col-span-7">
            <PilotWall />
          </ScrollReveal>
        </div>
      </section>
    </>
  );
}
