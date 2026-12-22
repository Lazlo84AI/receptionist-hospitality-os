import { useState } from 'react';
import { Edit3, AlertTriangle, Heart, Clock, Check, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { useProfiles, useLocations } from '@/hooks/useSupabaseData';
import { LocationSection } from '@/components/LocationSection';
import { ChecklistModal } from '@/components/modals/ChecklistModal';
import { ChecklistComponent } from '@/components/ChecklistComponent';
import { ReminderModal } from '@/components/modals/ReminderModal';
import { AttachmentModal } from '@/components/modals/AttachmentModal';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

const categories = [
  { id: 'incident', label: 'Ongoing Incident', icon: AlertTriangle, cssClass: 'category-incident' },
  { id: 'client_request', label: 'Client Request', icon: Heart, cssClass: 'category-client-request' },
  { id: 'follow_up', label: 'Follow-up', icon: Clock, cssClass: 'category-follow-up' },
  { id: 'internal_task', label: 'Internal Task', icon: Check, cssClass: 'category-internal-task' },
];

const originTypes = [
  { id: 'client', label: 'Client' },
  { id: 'team', label: 'Team' },
  { id: 'maintenance', label: 'Maintenance' },
];

const priorityLevels = [
  { id: 'normal', label: 'Normal' },
  { id: 'urgent', label: 'Urgent' },
];

const services = [
  { id: 'reception', label: 'Reception', enumRole: 'receptionist' },
  { id: 'housekeeping', label: 'Housekeeping', enumRole: 'Housekeeping Supervisor' },
  { id: 'maintenance', label: 'Maintenance', enumRole: 'tech maintenance team' },
  { id: 'direction', label: 'Direction', enumRole: 'Director' },
];

interface TaskCreationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTaskCreated?: () => void; // ← Nouveau callback pour refresh
}

export function TaskCreationModal({ isOpen, onClose, onTaskCreated }: TaskCreationModalProps) {
  const { profiles: hotelMembers } = useProfiles();
  const { locations } = useLocations();
  const { toast } = useToast();
  
  // Modal states
  const [isChecklistModalOpen, setIsChecklistModalOpen] = useState(false);
  const [isReminderModalOpen, setIsReminderModalOpen] = useState(false);
  const [isAttachmentModalOpen, setIsAttachmentModalOpen] = useState(false);
  
  // Data states
  const [checklists, setChecklists] = useState<Array<{ id: string; title: string; items: any[] }>>([]);
  const [reminders, setReminders] = useState<Array<{ id: string; subject: string; scheduleType: string; date?: Date; time?: string; shifts?: string[]; frequency?: string; endDate?: Date }>>([]);
  const [attachments, setAttachments] = useState<Array<{ id: string; name: string; size: number; type?: 'file' | 'link'; url?: string }>>([]);
  const [editingReminder, setEditingReminder] = useState<any>(null);
  
  const [formData, setFormData] = useState({
    title: '',
    category: '',
    originType: '',
    priority: 'normal',
    services: [] as string[],
    assignedMembers: [] as string[],
    location: '',
    description: '',
    guestName: '',
    roomNumber: '',
    recipient: '',
    dueDate: null as Date | null,
  });

  // Handlers
  const handleAddChecklist = (title: string) => {
    const newChecklist = {
      id: Date.now().toString(),
      title: title,
      items: [],
    };
    setChecklists(prev => [...prev, newChecklist]);
  };

  const handleDeleteChecklist = (checklistId: string) => {
    setChecklists(prev => prev.filter(checklist => checklist.id !== checklistId));
  };

  const handleUpdateChecklistItems = (checklistId: string, items: any[]) => {
    setChecklists(prev => 
      prev.map(checklist => 
        checklist.id === checklistId 
          ? { ...checklist, items }
          : checklist
      )
    );
  };

  const handleAddReminder = (reminderData: any) => {
    const newReminder = {
      id: Date.now().toString(),
      subject: reminderData.title || reminderData.subject,        // Mapper title → subject
      scheduleType: reminderData.schedule_type || reminderData.scheduleType,  // Mapper schedule_type → scheduleType
      date: reminderData.start_date ? new Date(reminderData.start_date) : reminderData.date,  // Convertir start_date → date
      time: reminderData.start_time || reminderData.time,         // Mapper start_time → time
      shifts: reminderData.shifts,
      frequency: reminderData.frequency,
      endDate: reminderData.recurrence_end_date ? new Date(reminderData.recurrence_end_date) : reminderData.endDate,
    };
    setReminders(prev => [...prev, newReminder]);
  };

  const handleUpdateReminder = (reminderId: string, reminderData: any) => {
    const updatedReminder = {
      id: reminderId,
      subject: reminderData.title || reminderData.subject,        // Mapper title → subject
      scheduleType: reminderData.schedule_type || reminderData.scheduleType,  // Mapper schedule_type → scheduleType
      date: reminderData.start_date ? new Date(reminderData.start_date) : reminderData.date,  // Convertir start_date → date
      time: reminderData.start_time || reminderData.time,         // Mapper start_time → time
      shifts: reminderData.shifts,
      frequency: reminderData.frequency,
      endDate: reminderData.recurrence_end_date ? new Date(reminderData.recurrence_end_date) : reminderData.endDate,
    };
    
    setReminders(prev => 
      prev.map(reminder => 
        reminder.id === reminderId ? updatedReminder : reminder
      )
    );
  };

  const handleDeleteReminder = (reminderId: string) => {
    setReminders(prev => prev.filter(reminder => reminder.id !== reminderId));
  };

  const handleAddAttachment = (attachmentData: any) => {
    setAttachments(prev => [...prev, attachmentData]);
  };

  const handleDeleteAttachment = (attachmentId: string) => {
    setAttachments(prev => prev.filter(attachment => attachment.id !== attachmentId));
  };

  const resetForm = () => {
    setFormData({
      title: '',
      category: '',
      originType: '',
      priority: 'normal',
      services: [] as string[],
      assignedMembers: [] as string[],
      location: '',
      description: '',
      guestName: '',
      roomNumber: '',
      recipient: '',
      dueDate: null,
    });
    setChecklists([]);
    setReminders([]);
    setAttachments([]);
  };



  const handleClose = () => {
    onClose();
    resetForm();
  };

  const handleCreateCard = async () => {
    
    try {
      // Validation des champs obligatoires
      if (!formData.title.trim()) {
        throw new Error('Titre obligatoire');
      }
      if (!formData.category) {
        throw new Error('Catégorie obligatoire');
      }

      // 0. RÉCUPÉRER USER ACTUEL
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) throw new Error('User not authenticated');

      // 1. RÉCUPÉRER LE SHIFT ACTIF DE L'UTILISATEUR
      const { data: shifts, error: shiftError } = await supabase
        .from('shifts')
        .select('id')
        .eq('user_id', user.id)
        .eq('status', 'active');

      if (shiftError) {
        console.error('Shift query error:', shiftError);
        throw new Error('Error checking active shift. Please try again.');
      }

      if (!shifts || shifts.length === 0) {
        throw new Error('No active shift found. Please start a shift before creating tasks.');
      }

      const activeShift = shifts[0];
      console.log('✅ Active shift found:', activeShift.id);


      // 2. VÉRIFICATION SERVICE(S) ET MEMBRE(S) ASSIGNÉ(S) OBLIGATOIRES
      if (formData.services.length === 0) {
        throw new Error('Please select at least one service.');
      }
      if (formData.assignedMembers.length === 0) {
        throw new Error('Please assign this task to at least one team member before creating it.');
      }

      // 3. IDS DES MEMBRES ASSIGNÉS
      // Les valeurs du sélecteur sont directement des staff_directory.id
      // (plus de re-match texte par full_name → fiable face aux homonymes).
      const assignedMemberIds = formData.assignedMembers;


      // 4. DONNÉES DU FORMULAIRE ADAPTÉES AU FORMAT TABLE TASK UNIFIÉE
      const taskData = {
        title: formData.title,                    // ✅ VRAIES DONNÉES
        description: formData.description || null, // ✅ VRAIES DONNÉES
        category: formData.category,               // ✅ VRAIES DONNÉES
        priority: formData.priority || 'normal',   // ✅ VRAIES DONNÉES
        service: services.find(s => formData.services.includes(s.id))?.id || 'reception', // ✅ premier service coché (colonne enum mono-valeur)
        origin_type: formData.originType || 'team', // ✅ VRAIES DONNÉES
        assigned_to: assignedMemberIds, // ✅ VRAIES DONNÉES
        location: formData.location || null,      // ✅ VRAIES DONNÉES
        status: 'pending',
        shift_id: activeShift.id,                 // ✅ LIEN VERS LE SHIFT ACTIF
        created_by: user.id,
        updated_by: user.id,
        // Champs spécifiques selon la catégorie
        ...(formData.category === 'client_request' && {
          guest_name: formData.guestName || null,
          // room_number supprimé - utilise location déjà défini plus haut
        }),
        // recipient supprimé - utilise assigned_to déjà défini plus haut

        // Ajouter les checklists si présentes
        checklist_items: checklists.length > 0 ? checklists : null
      };


      // 5. INSERTION DIRECTE DANS TABLE TASK
      const { data: result, error: insertError } = await supabase
        .from('task')
        .insert([taskData])
        .select()
        .single();

      if (insertError) {
        console.error('Détails erreur insertion:', insertError);
        throw new Error(`Erreur insertion: ${insertError.message}`);
      }


      // 6. AJOUTER LES REMINDERS DANS LA TABLE SÉPARÉE SI NÉCESSAIRE
      if (reminders.length > 0) {
        const reminderInserts = reminders.map(reminder => {
          
          let reminderTime;
          if (reminder.scheduleType === 'datetime' && reminder.date && reminder.time) {
            // Construction correcte en timezone locale (Lisbonne)
            const localDateTime = new Date(reminder.date);
            const [hours, minutes] = reminder.time.split(':');
            localDateTime.setHours(parseInt(hours), parseInt(minutes), 0, 0);
            reminderTime = localDateTime.toISOString();
          } else {
            // Valeur par défaut: maintenant + 1 heure
            reminderTime = new Date(Date.now() + 3600000).toISOString();
          }

          
          return {
            task_id: result.id,
            title: reminder.subject,
            message: reminder.subject,
            schedule_type: reminder.scheduleType || 'datetime',
            reminder_time: reminderTime,
            frequency: reminder.frequency || 'once',
            is_active: true,
            created_by: user.id
          };
        });

        const { error: reminderError } = await supabase
          .from('reminders')
          .insert(reminderInserts);

        if (reminderError) {
          console.warn('⚠️ Erreur ajout reminders:', reminderError);
        }
      }

      // 7. AJOUTER LES ATTACHMENTS DANS LA TABLE SÉPARÉE SI NÉCESSAIRE
      if (attachments.length > 0) {

        const attachmentInserts = [];
        for (const attachment of attachments) {
          let fileUrl = attachment.type === 'link' ? (attachment.url || null) : null;

          // Upload du fichier vers Supabase Storage
          if (attachment.type === 'file' && attachment.fileObject) {
            const filePath = `${result.id}/${Date.now()}-${attachment.name}`;
            const { error: uploadError } = await supabase.storage
              .from('task-attachments')
              .upload(filePath, attachment.fileObject, { upsert: false });

            if (!uploadError) {
              const { data: urlData } = supabase.storage
                .from('task-attachments')
                .getPublicUrl(filePath);
              fileUrl = urlData.publicUrl;
            } else {
              console.warn('⚠️ Upload Storage échoué pour', attachment.name, uploadError);
            }
          }

          attachmentInserts.push({
            task_id: result.id,
            filename: attachment.name,
            file_url: fileUrl,
            file_size: attachment.type === 'file' ? attachment.size : null,
            mime_type: attachment.type === 'file' ? attachment.fileType : null,
            attachment_type: attachment.type === 'link' ? 'other' : 'document',
            uploaded_by: user.id
          });
        }

        const { error: attachmentError } = await supabase
          .from('attachments')
          .insert(attachmentInserts);

        if (attachmentError) {
          console.warn('⚠️ Erreur ajout attachments en base:', attachmentError);
        }
      }

      toast({
        title: "Merci, ta carte a bien été enregistrée 🌟",
        description: `"${result.title}" a été ajoutée avec succès.`,
      });
      
      onClose();
      resetForm();
      
      // ✅ REFRESH DES DONNÉES
      if (onTaskCreated) {
        onTaskCreated(); // Callback pour rafraîchir les données
      }
      
    } catch (error) {
      toast({
        title: "Erreur de création",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  // Services cochés, dans l'ordre d'affichage de la liste `services`
  const selectedServiceIds = services
    .map(service => service.id)
    .filter(id => formData.services.includes(id));

  const memberDisplayName = (member: { full_name?: string | null; first_name?: string | null; last_name?: string | null }) =>
    member.full_name || `${member.first_name || ''} ${member.last_name || ''}`.trim();

  // Membres de TOUS les services cochés, triés par service puis par nom
  const assignableMembers = hotelMembers
    .filter(member => formData.services.includes(member.effective_service))
    .sort((a, b) => {
      const byService =
        selectedServiceIds.indexOf(a.effective_service) - selectedServiceIds.indexOf(b.effective_service);
      if (byService !== 0) return byService;
      return memberDisplayName(a).localeCompare(memberDisplayName(b));
    });

  // Décocher un service retire de la sélection uniquement ses propres membres
  const handleToggleService = (serviceId: string) => {
    setFormData(prev => {
      const wasSelected = prev.services.includes(serviceId);
      return {
        ...prev,
        services: wasSelected
          ? prev.services.filter(id => id !== serviceId)
          : [...prev.services, serviceId],
        assignedMembers: wasSelected
          ? prev.assignedMembers.filter(memberId =>
              hotelMembers.find(member => member.id === memberId)?.effective_service !== serviceId)
          : prev.assignedMembers,
      };
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="w-[calc(100%-1rem)] sm:w-full max-w-4xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader className="pb-4 border-b">
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
            <Edit3 className="h-5 w-5" />
            Create New Card / New task - Edit Mode
          </DialogTitle>
        </DialogHeader>
        
        <div className="space-y-6 pt-4">
          {/* Card Title */}
          <div className="space-y-3">
            <label className="text-sm font-medium text-foreground">
              Card Title *
            </label>
            <Input 
              placeholder="Descriptive card title"
              value={formData.title}
              onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
              className="transition-all duration-200 hover:border-hotel-yellow focus:border-hotel-yellow focus:ring-2 focus:ring-hotel-yellow/20"
            />
          </div>

          {/* Card Category Selection */}
          <div className="space-y-3">
            <label className="text-sm font-medium text-foreground">
              Card Category *
            </label>
            <div className="grid grid-cols-2 gap-3">
              {categories.map((category) => {
                const IconComponent = category.icon;
                const isSelected = formData.category === category.id;
                
                return (
                  <Card 
                    key={category.id}
                    className={cn(
                      "cursor-pointer transition-all duration-200 hover:scale-105 hover:shadow-md",
                      isSelected 
                        ? "ring-2 ring-hotel-yellow border-hotel-yellow" 
                        : "hover:border-hotel-yellow/50"
                    )}
                    onClick={() => setFormData(prev => ({ 
                      ...prev, 
                      category: category.id,
                      originType: category.id === 'client_request' ? 'client' : 
                                  category.id === 'internal_task' ? 'team' : prev.originType
                    }))}
                  >
                    <CardContent className="p-4 flex items-center gap-3">
                      <div className={cn(
                        "p-2 rounded-full",
                        category.cssClass
                      )}>
                        <IconComponent className="h-5 w-5" />
                      </div>
                      <span className={cn(
                        "font-medium",
                        isSelected ? "text-foreground font-medium" : "text-foreground"
                      )}>
                        {category.label}
                      </span>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>

          {/* Conditional Fields for Client Requests */}
          {formData.category === 'client_request' && (
            <div className="space-y-3">
              <label className="text-sm font-medium text-foreground">Client Name</label>
              <Input 
                placeholder="Client name"
                value={formData.guestName}
                onChange={(e) => setFormData(prev => ({ ...prev, guestName: e.target.value }))}
                className="transition-all duration-200 hover:border-hotel-yellow focus:border-hotel-yellow focus:ring-2 focus:ring-hotel-yellow/20"
              />
            </div>
          )}

          {/* Origin Type - Auto-filled or Dropdown */}
          <div className="space-y-3">
            <label className="text-sm font-medium text-foreground">
              Origin Type *
            </label>
            {(formData.category === 'client_request' || formData.category === 'internal_task') ? (
              <div className="h-10 flex items-center px-3 py-2 border border-input bg-muted/50 rounded-md text-sm text-muted-foreground">
                {formData.category === 'client_request' ? 'Client' : 'Team'} (auto-selected)
              </div>
            ) : (
              <Select 
                value={formData.originType} 
                onValueChange={(value) => setFormData(prev => ({ ...prev, originType: value }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select origin type" />
                </SelectTrigger>
                <SelectContent>
                  {originTypes.map((type) => (
                    <SelectItem key={type.id} value={type.id}>{type.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Priority Level */}
          <div className="space-y-3">
            <label className="text-sm font-medium text-foreground">
              Priority Level *
            </label>
            <div className="flex gap-3">
              {priorityLevels.map((priority) => (
                <Button
                  key={priority.id}
                  variant={formData.priority === priority.id ? "default" : "outline"}
                  onClick={() => setFormData(prev => ({ ...prev, priority: priority.id }))}
                  className={cn(
                    "transition-all duration-200",
                    formData.priority === priority.id 
                      ? "bg-hotel-yellow text-white border-hotel-yellow" 
                      : "hover:border-hotel-yellow/50"
                  )}
                >
                  {priority.label}
                </Button>
              ))}
            </div>
          </div>

          {/* Service and Assigned Members */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="text-sm font-medium text-foreground">
                Service(s) *
              </label>
              <Popover modal>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                  >
                    <span className={cn('truncate text-left', selectedServiceIds.length === 0 && 'text-muted-foreground')}>
                      {selectedServiceIds.length === 0
                        ? 'Select services'
                        : services
                            .filter(service => selectedServiceIds.includes(service.id))
                            .map(service => service.label)
                            .join(', ')}
                    </span>
                    <ChevronDown className="h-4 w-4 opacity-50 shrink-0" />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  className="flex w-[--radix-popover-trigger-width] flex-col p-2"
                  style={{ maxHeight: 'min(20rem, var(--radix-popover-content-available-height))' }}
                  align="start"
                  collisionPadding={8}
                >
                  <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain">
                    {services.map((service) => (
                      <label
                        key={service.id}
                        className="flex items-center space-x-3 p-2 rounded-md hover:bg-accent cursor-pointer text-sm"
                      >
                        <Checkbox
                          checked={formData.services.includes(service.id)}
                          onCheckedChange={() => handleToggleService(service.id)}
                        />
                        <span>{service.label}</span>
                      </label>
                    ))}
                  </div>
                  <PopoverClose asChild>
                    <Button type="button" size="sm" className="mt-2 w-full shrink-0">
                      OK
                    </Button>
                  </PopoverClose>
                </PopoverContent>
              </Popover>
            </div>
            
            <div className="space-y-3">
              <label className="text-sm font-medium text-foreground">
                Assigned Members *
              </label>
              {selectedServiceIds.length > 0 ? (
                <Popover modal>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                    >
                      <span className={cn('truncate text-left', formData.assignedMembers.length === 0 && 'text-muted-foreground')}>
                        {formData.assignedMembers.length === 0
                          ? 'Select members'
                          : hotelMembers
                              .filter(member => formData.assignedMembers.includes(member.id))
                              .map(member => memberDisplayName(member))
                              .join(', ')}
                      </span>
                      <ChevronDown className="h-4 w-4 opacity-50 shrink-0" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="flex w-[--radix-popover-trigger-width] flex-col p-2"
                    style={{ maxHeight: 'min(20rem, var(--radix-popover-content-available-height))' }}
                    align="start"
                    collisionPadding={8}
                  >
                    <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain">
                      {assignableMembers
                        .map((member) => (
                          <label
                            key={member.id}
                            className="flex items-center space-x-3 p-2 rounded-md hover:bg-accent cursor-pointer text-sm"
                          >
                            <Checkbox
                              checked={formData.assignedMembers.includes(member.id)}
                              onCheckedChange={() => setFormData(prev => ({
                                ...prev,
                                assignedMembers: prev.assignedMembers.includes(member.id)
                                  ? prev.assignedMembers.filter(id => id !== member.id)
                                  : [...prev.assignedMembers, member.id],
                              }))}
                            />
                            <span>
                              {memberDisplayName(member)} - {member.effective_hierarchy || '—'}
                            </span>
                          </label>
                        ))}
                    </div>
                    <PopoverClose asChild>
                      <Button type="button" size="sm" className="mt-2 w-full shrink-0">
                        OK
                      </Button>
                    </PopoverClose>
                  </PopoverContent>
                </Popover>
              ) : (
                <div className="h-10 flex items-center px-3 py-2 border border-input bg-muted text-muted-foreground rounded-md text-sm">
                  Select a service first
                </div>
              )}
            </div>
          </div>

          {/* Location Section */}
          <LocationSection
            formData={formData}
            setFormData={setFormData}
            locations={locations}
          />



          {/* Custom Description */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <label className="text-sm font-medium text-foreground">Custom Description</label>
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                💡 Describe precisely for better understanding
              </span>
            </div>
            <Textarea 
              placeholder="Describe precisely the situation or request..."
              value={formData.description}
              onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
              rows={4}
              className="transition-all duration-200 hover:border-hotel-yellow focus:border-hotel-yellow focus:ring-2 focus:ring-hotel-yellow/20"
            />
            {formData.category === 'client_request' && (
              <p className="text-sm text-muted-foreground italic">
                (with client name, context of the need and any personal information to be more friendly)
              </p>
            )}
          </div>

          {/* Task Enhancement Buttons */}
          <div className="flex flex-wrap gap-2 sm:gap-4">
            <Button
              variant="outline"
              className="flex items-center gap-2"
              onClick={() => setIsChecklistModalOpen(true)}
            >
              <span className="text-sm">✅</span>
              Add checklist
            </Button>
            <Button
              variant="outline"
              className="flex items-center gap-2"
              onClick={() => setIsReminderModalOpen(true)}
            >
              <span className="text-sm">⏰</span>
              Set up reminder / due date
            </Button>
            <Button
              variant="outline"
              className="flex items-center gap-2"
              onClick={() => setIsAttachmentModalOpen(true)}
            >
              <span className="text-sm">📎</span>
              Attachment
            </Button>
          </div>

          {/* Display Added Attachments */}
          {attachments.length > 0 && (
            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Added Attachments</div>
              {attachments.map((attachment) => (
                <div key={attachment.id} className="flex items-center justify-between p-3 bg-muted rounded-lg">
                  <div className="flex items-center gap-3">
                    <span className="text-sm">📎</span>
                    <div>
                      <p className="text-sm font-medium">
                        {attachment.type === 'link' ? 'Link: ' : ''}{attachment.name}
                      </p>
                      {attachment.type === 'link' ? (
                        <p className="text-xs text-muted-foreground">{attachment.url}</p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          {(attachment.size / 1024).toFixed(1)} KB
                        </p>
                      )}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDeleteAttachment(attachment.id)}
                  >
                    ×
                  </Button>
                </div>
              ))}
            </div>
          )}

          {/* Display Added Reminders */}
          {reminders.length > 0 && (
            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Added Reminders</div>
              {reminders.map((reminder) => (
                <div 
                  key={reminder.id} 
                  className="flex items-center justify-between p-3 bg-muted rounded-lg cursor-pointer hover:bg-muted/80"
                  onClick={() => {
                    setEditingReminder(reminder);
                    setIsReminderModalOpen(true);
                  }}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-sm">⏰</span>
                    <div>
                      <p className="text-sm font-medium">{reminder.subject}</p>
                      <p className="text-xs text-muted-foreground">
                        {reminder.scheduleType === 'datetime' && reminder.date && reminder.time
                          ? `${reminder.date.toLocaleDateString()} at ${reminder.time}`
                          : reminder.scheduleType === 'shifts' && reminder.shifts
                          ? `During ${reminder.shifts.join(', ')} shifts`
                          : 'Custom schedule'}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteReminder(reminder.id);
                    }}
                  >
                    ×
                  </Button>
                </div>
              ))}
            </div>
          )}

          {/* Display Added Checklists */}
          {checklists.length > 0 && (
            <div className="space-y-4">
              <div className="text-sm font-medium text-muted-foreground">Added Checklists</div>
              {checklists.map((checklist) => (
                <ChecklistComponent
                  key={checklist.id}
                  title={checklist.title}
                  onDelete={() => handleDeleteChecklist(checklist.id)}
                  onItemsChange={(items) => handleUpdateChecklistItems(checklist.id, items)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row justify-center gap-3 pt-4 border-t">
          <Button 
            variant="outline" 
            onClick={handleClose}
            className="w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button 
            variant="outline" 
            onClick={handleCreateCard}
            className="w-full sm:w-auto px-8 py-3 sm:min-w-[180px] text-[#BBA57A] bg-[#1E1A37] border-[#BBA57A] hover:bg-[#DEAE35] hover:text-[#1E1A37] hover:border-[#DEAE35] transition-all duration-300 font-medium"
          >
            Create Card
          </Button>

        </div>
      </DialogContent>

      {/* Sub-Modals */}
      <ReminderModal
        isOpen={isReminderModalOpen}
        onClose={() => {
          setIsReminderModalOpen(false);
          setEditingReminder(null);
        }}
        taskTitle={formData.title}
        editingReminder={editingReminder}
        onSave={(reminderData) => {
          if (editingReminder) {
            handleUpdateReminder(editingReminder.id, reminderData);
          } else {
            handleAddReminder(reminderData);
          }
        }}
      />

      <ChecklistModal
        isOpen={isChecklistModalOpen}
        onClose={() => setIsChecklistModalOpen(false)}
        onAdd={handleAddChecklist}
      />

      <AttachmentModal
        isOpen={isAttachmentModalOpen}
        onClose={() => setIsAttachmentModalOpen(false)}
        onSave={(attachmentData) => setAttachments(attachmentData)}
        onUpdate={() => {}}
      />
    </Dialog>
  );
}