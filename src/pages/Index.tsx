import { useRef, useState } from 'react';
import { Header } from '@/components/Header';
import { Sidebar } from '@/components/Sidebar';
import { VoiceCommandButton } from '@/components/VoiceCommandButton';
import { IncidentsCard } from '@/components/IncidentsCard';
import { ClientRequestsCard } from '@/components/ClientRequestsCard';
import { FollowUpsCard } from '@/components/FollowUpsCard';
import { OnboardingCarousel } from '@/components/help/OnboardingCarousel';
import { useOnboarding } from '@/hooks/useOnboarding';
import { cn } from '@/lib/utils';

const Index = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { shouldShowOnboarding, closeOnboarding } = useOnboarding();

  // Sous 768 px, les deux colonnes defilent horizontalement avec aimantation :
  // l'indicateur suit la colonne affichee.
  const colonnesRef = useRef<HTMLDivElement>(null);
  const [colonneActive, setColonneActive] = useState(0);
  const handleColonnesScroll = () => {
    const el = colonnesRef.current;
    if (!el) return;
    setColonneActive(el.scrollLeft > el.clientWidth / 2 ? 1 : 0);
  };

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

          {/* Dashboard Grid - Row 1: 50/50 Layout */}
          <div className="mb-8">
            <div
              ref={colonnesRef}
              onScroll={handleColonnesScroll}
              className="flex flex-row space-x-8 max-md:snap-x max-md:snap-mandatory max-md:overflow-x-auto max-md:overscroll-x-contain max-md:[-ms-overflow-style:none] max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden"
            >
              <div className="flex-1 max-md:w-full max-md:shrink-0 max-md:basis-full max-md:snap-start">
                <IncidentsCard />
              </div>
              <div className="flex-1 max-md:w-full max-md:shrink-0 max-md:basis-full max-md:snap-start">
                <ClientRequestsCard />
              </div>
            </div>
            <div className="mt-4 flex items-center justify-center gap-2 md:hidden" aria-hidden="true">
              {[0, 1].map((index) => (
                <span
                  key={index}
                  className={cn(
                    'h-2 w-2 rounded-full transition-colors',
                    colonneActive === index ? 'bg-hotel-navy' : 'bg-hotel-navy/30'
                  )}
                />
              ))}
            </div>
          </div>

          {/* Zone 3: Relances - Full Width */}
          <div className="w-full">
            <FollowUpsCard />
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
