import { useEffect, useRef, useState } from 'react';
import { Header } from '@/components/Header';
import { Sidebar } from '@/components/Sidebar';
import { VoiceCommandButton } from '@/components/VoiceCommandButton';
import { IncidentsCard } from '@/components/IncidentsCard';
import { ClientRequestsCard } from '@/components/ClientRequestsCard';
import { FollowUpsCard } from '@/components/FollowUpsCard';
import { OnboardingCarousel } from '@/components/help/OnboardingCarousel';
import { useOnboarding } from '@/hooks/useOnboarding';
import { cn } from '@/lib/utils';

// Libelles du repere de navigation, dans l'ordre des colonnes.
const COLONNES = ['Ongoing Incidents', 'Client Requests', 'Follow-ups and Tasks'];

// Colonne : pleine largeur et aimantee sous 1024 px, mise en page d'origine au-dessus.
const COLONNE = 'w-[90%] shrink-0 grow-0 basis-[90%] snap-start';

const Index = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { shouldShowOnboarding, closeOnboarding } = useOnboarding();

  // Sous 1024 px, les trois colonnes defilent horizontalement avec aimantation.
  const colonnesRef = useRef<HTMLDivElement>(null);
  const repereRef = useRef<HTMLDivElement>(null);
  const [colonneActive, setColonneActive] = useState(0);

  // Colonne affichee = celle dont le bord gauche est le plus proche du bord
  // gauche de la zone visible.
  const handleColonnesScroll = () => {
    const el = colonnesRef.current;
    if (!el) return;
    const gauche = el.getBoundingClientRect().left;
    let proche = 0;
    let ecartMin = Infinity;
    Array.from(el.children).forEach((colonne, index) => {
      const ecart = Math.abs(colonne.getBoundingClientRect().left - gauche);
      if (ecart < ecartMin) {
        ecartMin = ecart;
        proche = index;
      }
    });
    setColonneActive(proche);
  };

  const allerALaColonne = (index: number) => {
    const el = colonnesRef.current;
    const cible = el?.children[index] as HTMLElement | undefined;
    if (!el || !cible) return;
    const dx = cible.getBoundingClientRect().left - el.getBoundingClientRect().left;
    el.scrollTo({ left: el.scrollLeft + dx, behavior: 'smooth' });
  };

  // Le libelle actif reste visible dans le repere, sans jamais faire defiler la page.
  useEffect(() => {
    const barre = repereRef.current;
    const actif = barre?.children[colonneActive] as HTMLElement | undefined;
    if (!barre || !actif) return;
    const dx = actif.getBoundingClientRect().left - barre.getBoundingClientRect().left;
    barre.scrollTo({ left: barre.scrollLeft + dx - 8, behavior: 'smooth' });
  }, [colonneActive]);

  return (
    <div className="min-h-screen bg-hotel-white">
      {/* Header */}
      <Header onMenuToggle={() => setSidebarOpen(true)} />

      {/* Sidebar */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main Content */}
      <main className="p-8">
        <div className="max-w-7xl mx-auto">
          {/* Dashboard Title */}
          <div className="mb-8">
            <h1 className="text-3xl decoeur-title text-hotel-navy mb-2">Dashboard: Top Priorities</h1>
            <p className="decoeur-body text-hotel-navy/70 text-lg">with the highest impact on customer experience.</p>
          </div>

          {/* Repere de navigation entre les colonnes, colle sous le bandeau */}
          <div className="sticky top-16 z-40 -mx-8 mb-4 flex items-center gap-2 border-b border-hotel-navy/10 bg-hotel-white/95 px-8 py-2 backdrop-blur lg:hidden">
            <div
              ref={repereRef}
              className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {COLONNES.map((libelle, index) => (
                <button
                  key={libelle}
                  type="button"
                  onClick={() => allerALaColonne(index)}
                  aria-current={colonneActive === index ? 'true' : undefined}
                  className={cn(
                    'shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-sm transition-colors',
                    colonneActive === index
                      ? 'bg-hotel-yellow text-white'
                      : 'text-hotel-navy/60 hover:text-hotel-navy'
                  )}
                >
                  {libelle}
                </button>
              ))}
            </div>
            {colonneActive < COLONNES.length - 1 && (
              <span aria-hidden="true" className="shrink-0 pl-1 text-hotel-navy/60">
                →
              </span>
            )}
          </div>

          {/* Dashboard Grid - Row 1: 50/50 Layout */}
          <div
            ref={colonnesRef}
            onScroll={handleColonnesScroll}
            className="flex flex-row flex-nowrap items-start gap-x-4 gap-y-8 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex-wrap lg:items-stretch lg:gap-x-8 lg:snap-none lg:overflow-x-visible"
          >
            <div className={cn(COLONNE, 'lg:w-auto lg:flex-1')}>
              <IncidentsCard />
            </div>
            <div className={cn(COLONNE, 'lg:w-auto lg:flex-1')}>
              <ClientRequestsCard />
            </div>
            {/* Zone 3: Relances - Full Width */}
            <div className={cn(COLONNE, 'lg:w-full lg:basis-full')}>
              <FollowUpsCard />
            </div>
          </div>

        </div>
      </main>

      {/* Floating Voice Command Button */}
      <VoiceCommandButton />

      {/* Onboarding Carousel */}
      <OnboardingCarousel
        open={shouldShowOnboarding}
        onClose={closeOnboarding}
      />
    </div>
  );
};

export default Index;
