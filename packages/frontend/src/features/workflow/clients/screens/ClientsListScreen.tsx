"use client";

import React, { useState, useEffect } from 'react';
import {
    Box,
    Typography,
    Card,
    CardContent,
    IconButton,
    Alert,
    Snackbar,
    Chip,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Button,
    TextField,
    Grid,
    CircularProgress,
    Tabs,
    Tab,
    Link,
    TableContainer,
    Table,
    TableHead,
    TableRow,
    TableCell,
    TableBody,
} from '@mui/material';
import { StudioTable, type StudioColumn } from '@/shared/ui';
import { sectionColors } from '@/shared/theme/tokens';
import {
    Visibility as ViewIcon,
    Email as EmailIcon,
    Phone as PhoneIcon,
    Business as BusinessIcon,
    Edit as EditIcon,
    Delete as DeleteIcon,
    Add as AddIcon,
    Person as PersonIcon,
    Folder as ProjectIcon,
    Numbers as CountIcon,
    Settings as ActionsIcon,
} from '@mui/icons-material';
import { clientsApi } from '@/features/workflow/clients/api';

function formatCalendarDate(value: Date | string | null | undefined): string {
    if (!value) return '';
    const iso = value instanceof Date ? value.toISOString() : String(value);
    const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return '';
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return date.toLocaleDateString('en-GB', {
        timeZone: 'UTC',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

function relationshipLabel(type: string | undefined): string | null {
    if (type === 'Client_Lead') return 'Lead';
    if (type === 'Client') return 'Client';
    return null;
}

function contactLabel(client: { display_name?: string | null; couple_name?: string | null; contact: { full_name?: string; first_name?: string; last_name?: string; email?: string } }): string {
    if (client.display_name) return client.display_name;
    if (client.contact.full_name) return client.contact.full_name;
    const name = [client.contact.first_name, client.contact.last_name].filter(Boolean).join(' ');
    return name || client.contact.email || 'Client';
}
import type { Client, ClientListItem, CreateClientData, UpdateClientData } from '@/features/workflow/clients/types';
import { useBrand } from '@/features/platform/brand';

export function ClientsListScreen() {
    // Brand context
    const { currentBrand } = useBrand();

    // Data states
    const [clients, setClients] = useState<ClientListItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    // Dialog states
    const [viewDialogOpen, setViewDialogOpen] = useState(false);
    const [formDialogOpen, setFormDialogOpen] = useState(false);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [selectedClient, setSelectedClient] = useState<Client | null>(null);
    const [editingClient, setEditingClient] = useState<ClientListItem | null>(null);
    const [deletingClient, setDeletingClient] = useState<ClientListItem | null>(null);

    // Tab state for client detail view
    const [currentTab, setCurrentTab] = useState(0);

    const [memberForm, setMemberForm] = useState({ first_name: '', last_name: '', email: '' });
    const [memberError, setMemberError] = useState<string | null>(null);

    // Form states
    const [formData, setFormData] = useState<CreateClientData>({
        first_name: '',
        last_name: '',
        email: '',
        phone_number: '',
        company_name: '',
    });
    const [formErrors, setFormErrors] = useState<Record<string, string>>({});
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Notification states
    const [notification, setNotification] = useState<{ message: string; severity: 'success' | 'error' } | null>(null);

    const showNotification = (message: string, severity: 'success' | 'error') => {
        setNotification({ message, severity });
    };

    // Load clients
    const loadClients = async () => {
        try {
            setIsLoading(true);
            const data = await clientsApi.getAll();
            setClients(data);
        } catch (error) {
            console.error('Failed to load clients:', error);
            showNotification('Failed to load clients', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        if (currentBrand) {
            loadClients();
        }
    }, [currentBrand]);

    // Form validation
    const validateForm = (data: CreateClientData | UpdateClientData): Record<string, string> => {
        const errors: Record<string, string> = {};

        if (!data.first_name?.trim()) {
            errors.first_name = 'First name is required';
        }

        if (!data.last_name?.trim()) {
            errors.last_name = 'Last name is required';
        }

        if (!data.email?.trim()) {
            errors.email = 'Email is required';
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
            errors.email = 'Please enter a valid email address';
        }

        return errors;
    };

    // Dialog handlers
    const openCreateDialog = () => {
        setFormData({
            first_name: '',
            last_name: '',
            email: '',
            phone_number: '',
            company_name: '',
        });
        setFormErrors({});
        setEditingClient(null);
        setFormDialogOpen(true);
    };

    const openEditDialog = (client: ClientListItem) => {
        setFormData({
            first_name: client.contact.first_name || '',
            last_name: client.contact.last_name || '',
            email: client.contact.email,
            phone_number: client.contact.phone_number || '',
            company_name: client.contact.company_name || '',
        });
        setFormErrors({});
        setEditingClient(client);
        setFormDialogOpen(true);
    };

    const openDeleteDialog = (client: ClientListItem) => {
        setDeletingClient(client);
        setDeleteDialogOpen(true);
    };

    const openViewDialog = async (clientId: number) => {
        try {
            const client = await clientsApi.getById(clientId);
            setSelectedClient(client);
            setViewDialogOpen(true);
        } catch (error) {
            console.error('Failed to load client details:', error);
            showNotification('Failed to load client details', 'error');
        }
    };

    // CRUD operations
    const handleSubmit = async () => {
        const errors = validateForm(formData);
        setFormErrors(errors);

        if (Object.keys(errors).length > 0) {
            return;
        }

        setIsSubmitting(true);
        try {
            if (editingClient) {
                await clientsApi.update(editingClient.id, formData);
                showNotification('Client updated successfully', 'success');
            } else {
                await clientsApi.create(formData);
                showNotification('Client created successfully', 'success');
            }

            setFormDialogOpen(false);
            await loadClients();
        } catch (error) {
            console.error('Failed to save client:', error);
            showNotification(
                `Failed to ${editingClient ? 'update' : 'create'} client`,
                'error'
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDelete = async () => {
        if (!deletingClient) return;

        try {
            await clientsApi.delete(deletingClient.id);
            showNotification('Client archived successfully', 'success');
            setDeleteDialogOpen(false);
            setDeletingClient(null);
            await loadClients();
        } catch (error) {
            console.error('Failed to delete client:', error);
            showNotification('Failed to archive client', 'error');
        }
    };

    const handleFormChange = (field: keyof CreateClientData, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
        if (formErrors[field]) {
            setFormErrors(prev => ({ ...prev, [field]: '' }));
        }
    };

    const getProjectStatusColor = (status: string) => {
        switch (status.toLowerCase()) {
            case 'active': return 'success';
            case 'completed': return 'primary';
            case 'on_hold': return 'warning';
            case 'cancelled': return 'error';
            default: return 'default';
        }
    };

    return (
        <Box>
            {/* Header */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                <Typography variant="h4" component="h1" sx={{ fontWeight: 600 }}>
                    Customers
                </Typography>
                <Button
                    variant="contained"
                    startIcon={<AddIcon />}
                    onClick={openCreateDialog}
                    sx={{
                        bgcolor: 'primary.main',
                        '&:hover': { bgcolor: 'primary.dark' }
                    }}
                >
                    New Client
                </Button>
            </Box>

            {/* Clients Table */}
            <Card>
                <CardContent
                    sx={{
                        // Layout already pads the page; keep a small card inset on phone, not a second full gutter
                        px: { xs: 1.25, md: 2 },
                        py: { xs: 1.5, md: 2 },
                        '&:last-child': { pb: { xs: 1.5, md: 2 } },
                    }}
                >
                    <Typography variant="h6" sx={{ mb: 2, fontWeight: 500 }}>
                        All customers
                    </Typography>

                    {isLoading ? (
                        <Box sx={{ textAlign: 'center', py: 4 }}>
                            <Typography variant="body1" color="text.secondary">
                                Loading clients...
                            </Typography>
                        </Box>
                    ) : clients.length === 0 ? (
                        <Box sx={{ textAlign: 'center', py: 4 }}>
                            <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
                                No customers found
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                A couple appears here when an inquiry is submitted.
                            </Typography>
                        </Box>
                    ) : (
                        <StudioTable
                            sectionColor={sectionColors.clients}
                            columns={[
                                {
                                    key: 'contact',
                                    label: 'Contact',
                                    flex: 3,
                                    headerIcon: <PersonIcon />,
                                    render: (client) => {
                                        const relationship = relationshipLabel(client.contact.type);
                                        return (
                                        <Box>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                                                <Typography variant="body2" sx={{ fontWeight: 500, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                    {contactLabel(client)}
                                                </Typography>
                                                {relationship ? (
                                                    <Chip label={relationship} size="small" variant="outlined" sx={{ flexShrink: 0 }} />
                                                ) : null}
                                            </Box>
                                            {client.contact.email && (
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.35, minWidth: 0 }}>
                                                    <EmailIcon sx={{ fontSize: 13, color: 'rgba(255,255,255,0.3)', flexShrink: 0 }} />
                                                    <Typography variant="caption" color="text.secondary" noWrap title={client.contact.email}>
                                                        {client.contact.email}
                                                    </Typography>
                                                </Box>
                                            )}
                                            {client.contact.phone_number && (
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.2, minWidth: 0 }}>
                                                    <PhoneIcon sx={{ fontSize: 13, color: 'rgba(255,255,255,0.3)', flexShrink: 0 }} />
                                                    <Typography variant="caption" color="text.secondary" noWrap>
                                                        {client.contact.phone_number}
                                                    </Typography>
                                                </Box>
                                            )}
                                            {client.contact.company_name && (
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.2, minWidth: 0 }}>
                                                    <BusinessIcon sx={{ fontSize: 13, color: 'rgba(255,255,255,0.3)', flexShrink: 0 }} />
                                                    <Typography variant="caption" color="text.secondary" noWrap>
                                                        {client.contact.company_name}
                                                    </Typography>
                                                </Box>
                                            )}
                                        </Box>
                                        );
                                    },
                                },
                                {
                                    key: 'latest_project',
                                    label: 'Latest Project',
                                    flex: 2,
                                    headerIcon: <ProjectIcon />,
                                    mobileLabel: false,
                                    render: (client) => {
                                        const recordLinkSx = {
                                            textDecoration: 'none',
                                            color: 'primary.main',
                                            fontWeight: 500,
                                            '&:hover': { textDecoration: 'underline' },
                                        };
                                        if (client.latest_project_id && client.latest_project_name) {
                                            return (
                                                <Box>
                                                    <Link
                                                        href={`/projects/${client.latest_project_id}`}
                                                        onClick={(event) => event.stopPropagation()}
                                                        sx={recordLinkSx}
                                                    >
                                                        {client.latest_project_name}
                                                    </Link>
                                                    {client.latest_wedding_date ? (
                                                        <Typography variant="caption" color="text.secondary" display="block">
                                                            {formatCalendarDate(client.latest_wedding_date)}
                                                        </Typography>
                                                    ) : null}
                                                </Box>
                                            );
                                        }
                                        if (client.inquiry_id) {
                                            return (
                                                <Box>
                                                    {client.latest_wedding_date ? (
                                                        <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                                            {formatCalendarDate(client.latest_wedding_date)}
                                                        </Typography>
                                                    ) : null}
                                                    <Link
                                                        href={`/inquiries/${client.inquiry_id}`}
                                                        onClick={(event) => event.stopPropagation()}
                                                        sx={recordLinkSx}
                                                    >
                                                        View inquiry
                                                    </Link>
                                                </Box>
                                            );
                                        }
                                        return (
                                            <Typography variant="body2" color="text.secondary">
                                                No projects
                                            </Typography>
                                        );
                                    },
                                },
                                {
                                    key: 'total_projects',
                                    label: 'Total Projects',
                                    width: 130,
                                    headerIcon: <CountIcon />,
                                    align: 'center',
                                    mobileLabel: 'Projects',
                                    render: (client) => (
                                        <Typography variant="body2" color="text.secondary">
                                            {client.project_count ?? '—'}
                                        </Typography>
                                    ),
                                },
                                {
                                    key: 'actions',
                                    label: 'Actions',
                                    width: 140,
                                    align: 'center',
                                    mobileRole: 'actions',
                                    render: (client) => (
                                        <Box sx={{ display: 'flex', gap: 0.5, justifyContent: 'center' }} onClick={(e) => e.stopPropagation()}>
                                            <IconButton
                                                onClick={() => openViewDialog(client.id)}
                                                size="small"
                                                color="primary"
                                                title="View Details"
                                            >
                                                <ViewIcon fontSize="small" />
                                            </IconButton>
                                            <IconButton
                                                onClick={() => openEditDialog(client)}
                                                size="small"
                                                color="secondary"
                                                title="Edit Client"
                                            >
                                                <EditIcon fontSize="small" />
                                            </IconButton>
                                            <IconButton
                                                onClick={() => openDeleteDialog(client)}
                                                size="small"
                                                color="error"
                                                title="Archive Client"
                                            >
                                                <DeleteIcon fontSize="small" />
                                            </IconButton>
                                        </Box>
                                    ),
                                },
                            ] as StudioColumn<ClientListItem>[]}
                            rows={clients}
                            getRowKey={(c) => c.id}
                            onRowClick={(c) => openViewDialog(c.id)}
                            emptyMessage="No customers found"
                        />
                    )}
                </CardContent>
            </Card>

            {/* View Client Dialog - Unified Client Hub */}
            <Dialog open={viewDialogOpen} onClose={() => { setViewDialogOpen(false); setCurrentTab(0); }} maxWidth="lg" fullWidth>
                <DialogTitle>
                    {selectedClient ? `${contactLabel(selectedClient)} — Client` : 'Client Details'}
                </DialogTitle>
                <DialogContent>
                    {selectedClient && (
                        <Box sx={{ width: '100%' }}>
                            {/* Tab Navigation */}
                            <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
                                <Tabs value={currentTab} onChange={(e, newValue) => setCurrentTab(newValue)}>
                                    <Tab label="Details" />
                                    <Tab label={`Projects (${selectedClient.projects.length})`} />
                                    <Tab label="Inquiry History" />
                                    <Tab label={`Invoices (${selectedClient.invoices?.length ?? 0})`} />
                                </Tabs>
                            </Box>

                            {/* Tab 1: Details */}
                            <Box hidden={currentTab !== 0} sx={{ p: 3 }}>
                                <Typography variant="h6" sx={{ mb: 2 }}>Contact Information</Typography>
                                <Grid container spacing={2}>
                                    <Grid item xs={12} sm={6}>
                                        <Typography variant="body2" color="text.secondary">First Name</Typography>
                                        <Typography variant="body1" sx={{ fontWeight: 500 }}>
                                            {selectedClient.contact.first_name}
                                        </Typography>
                                    </Grid>
                                    <Grid item xs={12} sm={6}>
                                        <Typography variant="body2" color="text.secondary">Last Name</Typography>
                                        <Typography variant="body1" sx={{ fontWeight: 500 }}>
                                            {selectedClient.contact.last_name}
                                        </Typography>
                                    </Grid>
                                    <Grid item xs={12} sm={6}>
                                        <Typography variant="body2" color="text.secondary">Email</Typography>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                            <EmailIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
                                            <Typography variant="body1">{selectedClient.contact.email}</Typography>
                                        </Box>
                                    </Grid>
                                    {selectedClient.contact.phone_number && (
                                        <Grid item xs={12} sm={6}>
                                            <Typography variant="body2" color="text.secondary">Phone</Typography>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                <PhoneIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
                                                <Typography variant="body1">{selectedClient.contact.phone_number}</Typography>
                                            </Box>
                                        </Grid>
                                    )}
                                    {selectedClient.partner_name && (
                                        <Grid item xs={12} sm={6}>
                                            <Typography variant="body2" color="text.secondary">Partner</Typography>
                                            <Typography variant="body1" sx={{ fontWeight: 500 }}>
                                                {selectedClient.partner_name}
                                            </Typography>
                                        </Grid>
                                    )}
                                    {selectedClient.contact.company_name && (
                                        <Grid item xs={12}>
                                            <Typography variant="body2" color="text.secondary">Company</Typography>
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                <BusinessIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
                                                <Typography variant="body1">{selectedClient.contact.company_name}</Typography>
                                            </Box>
                                        </Grid>
                                    )}
                                    {selectedClient.created_at && (
                                    <Grid item xs={12}>
                                        <Typography variant="body2" color="text.secondary">Client Since</Typography>
                                        <Typography variant="body1">
                                            {formatCalendarDate(selectedClient.created_at)}
                                        </Typography>
                                    </Grid>
                                    )}
                                    <Grid item xs={12}>
                                        <Typography variant="h6" sx={{ mt: 2, mb: 1 }}>People on this account</Typography>
                                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                                            {selectedClient.account_type || 'Individual'} account. Adding a person does not change contracts, invoices, or portal access.
                                            {selectedClient.partner_name ? ` Partner name on file: ${selectedClient.partner_name}. That name is not a contact until you add them.` : ''}
                                        </Typography>
                                        {(selectedClient.memberships ?? []).map((member) => (
                                            <Box key={member.id} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.5 }}>
                                                <Typography variant="body1">
                                                    {[member.contact.first_name, member.contact.last_name].filter(Boolean).join(' ') || member.contact.email}
                                                </Typography>
                                                <Typography variant="body2" color="text.secondary">
                                                    {member.is_primary ? 'Primary' : 'Additional'} · {member.contact.email}
                                                </Typography>
                                            </Box>
                                        ))}
                                        <Box sx={{ display: 'flex', gap: 1, mt: 2, flexWrap: 'wrap' }}>
                                            <TextField size="small" label="First name" value={memberForm.first_name} onChange={(event) => setMemberForm((current) => ({ ...current, first_name: event.target.value }))} />
                                            <TextField size="small" label="Last name" value={memberForm.last_name} onChange={(event) => setMemberForm((current) => ({ ...current, last_name: event.target.value }))} />
                                            <TextField size="small" label="Email" value={memberForm.email} onChange={(event) => setMemberForm((current) => ({ ...current, email: event.target.value }))} />
                                            <Button
                                                variant="outlined"
                                                disabled={isSubmitting}
                                                onClick={async () => {
                                                    if (!selectedClient) return;
                                                    setMemberError(null);
                                                    setIsSubmitting(true);
                                                    try {
                                                        await clientsApi.addMember(selectedClient.id, memberForm);
                                                        const updated = await clientsApi.getById(selectedClient.id);
                                                        setSelectedClient(updated);
                                                        setMemberForm({ first_name: '', last_name: '', email: '' });
                                                        showNotification('Contact added to this account', 'success');
                                                        await loadClients();
                                                    } catch (error) {
                                                        const message = error instanceof Error ? error.message : 'Could not add this contact';
                                                        setMemberError(message);
                                                    } finally {
                                                        setIsSubmitting(false);
                                                    }
                                                }}
                                            >
                                                Add contact
                                            </Button>
                                        </Box>
                                        {memberError && <Alert severity="error" sx={{ mt: 1 }}>{memberError}</Alert>}
                                    </Grid>
                                </Grid>
                            </Box>

                            {/* Tab 2: Projects */}
                            <Box hidden={currentTab !== 1} sx={{ p: 3 }}>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                                    <Typography variant="h6">Projects</Typography>
                                    <Button
                                        variant="contained"
                                        startIcon={<AddIcon />}
                                        size="small"
                                        onClick={() => {
                                            showNotification('New project creation coming soon!', 'success');
                                        }}
                                    >
                                        New Project
                                    </Button>
                                </Box>

                                {selectedClient.projects.length === 0 ? (
                                    <Box sx={{ textAlign: 'center', py: 4 }}>
                                        <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
                                            No projects found for this client.
                                        </Typography>
                                        <Typography variant="body2" color="text.secondary">
                                            Create a new project to get started.
                                        </Typography>
                                    </Box>
                                ) : (
                                    <TableContainer>
                                        <Table>
                                            <TableHead>
                                                <TableRow>
                                                    <TableCell>Project Name</TableCell>
                                                    <TableCell>Status</TableCell>
                                                    <TableCell>Event Date</TableCell>
                                                    <TableCell>Created</TableCell>
                                                    <TableCell>Actions</TableCell>
                                                </TableRow>
                                            </TableHead>
                                            <TableBody>
                                                {selectedClient.projects.map((project) => (
                                                    <TableRow key={project.id}>
                                                        <TableCell>
                                                            <Link
                                                                href={`/projects/${project.id}`}
                                                                sx={{
                                                                    textDecoration: 'none',
                                                                    color: 'primary.main',
                                                                    fontWeight: 500,
                                                                    '&:hover': { textDecoration: 'underline' }
                                                                }}
                                                            >
                                                                {project.name || (project as { project_name?: string }).project_name || 'Project'}
                                                            </Link>
                                                        </TableCell>
                                                        <TableCell>
                                                            <Chip
                                                                label={project.status || 'Active'}
                                                                size="small"
                                                                color={getProjectStatusColor(String(project.status || 'active')) as 'success' | 'primary' | 'warning' | 'error' | 'default'}
                                                            />
                                                        </TableCell>
                                                        <TableCell>
                                                            {formatCalendarDate(
                                                                (project as { wedding_date?: string | Date | null }).wedding_date
                                                                || project.start_date
                                                            ) || '—'}
                                                        </TableCell>
                                                        <TableCell>
                                                            {formatCalendarDate(project.created_at) || '—'}
                                                        </TableCell>
                                                        <TableCell>
                                                            <Button
                                                                size="small"
                                                                variant="outlined"
                                                                onClick={() => {
                                                                    window.open(`/projects/${project.id}`, '_blank');
                                                                }}
                                                            >
                                                                View
                                                            </Button>
                                                        </TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </TableContainer>
                                )}
                            </Box>

                            {/* Tab 3: Inquiry History */}
                            <Box hidden={currentTab !== 2} sx={{ p: 3 }}>
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                                    <Typography variant="h6">Original Inquiry</Typography>
                                    {selectedClient.inquiry?.id ? (
                                        <Button
                                            href={`/inquiries/${selectedClient.inquiry.id}`}
                                            variant="outlined"
                                            size="small"
                                        >
                                            Open inquiry
                                        </Button>
                                    ) : null}
                                </Box>
                                {selectedClient.inquiry ? (
                                    <Grid container spacing={3}>
                                        <Grid item xs={12} sm={6}>
                                            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                                                Lead Source
                                            </Typography>
                                            <Typography variant="body1" sx={{ fontWeight: 500 }}>
                                                {(selectedClient.inquiry as { lead_source?: string | null }).lead_source
                                                    || selectedClient.inquiry.source
                                                    || 'Not specified'}
                                            </Typography>
                                        </Grid>
                                        <Grid item xs={12} sm={6}>
                                            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                                                Status
                                            </Typography>
                                            <Chip
                                                label={selectedClient.inquiry.status}
                                                size="small"
                                                color="primary"
                                            />
                                        </Grid>
                                        <Grid item xs={12} sm={6}>
                                            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                                                Event Date
                                            </Typography>
                                            <Typography variant="body1">
                                                {formatCalendarDate(
                                                    (selectedClient.inquiry as { wedding_date?: string | Date | null }).wedding_date
                                                    || selectedClient.inquiry.event_date
                                                ) || 'Not specified'}
                                            </Typography>
                                        </Grid>
                                        <Grid item xs={12} sm={6}>
                                            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                                                Inquiry Date
                                            </Typography>
                                            <Typography variant="body1">
                                                {formatCalendarDate(selectedClient.inquiry.created_at) || '—'}
                                            </Typography>
                                        </Grid>
                                        {selectedClient.inquiry.notes && (
                                            <Grid item xs={12}>
                                                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                                                    Original Notes
                                                </Typography>
                                                <Box sx={{
                                                    p: 2,
                                                    bgcolor: 'grey.50',
                                                    borderRadius: 1,
                                                    border: '1px solid',
                                                    borderColor: 'grey.200'
                                                }}>
                                                    <Typography variant="body2">
                                                        {selectedClient.inquiry.notes}
                                                    </Typography>
                                                </Box>
                                            </Grid>
                                        )}
                                        <Grid item xs={12}>
                                            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                                                Contact at Inquiry Time
                                            </Typography>
                                            <Box sx={{ p: 2, bgcolor: 'grey.50', borderRadius: 1 }}>
                                                <Typography variant="body2">
                                                    <strong>Name:</strong> {selectedClient.inquiry.contact.full_name
                                                        || [selectedClient.inquiry.contact.first_name, selectedClient.inquiry.contact.last_name].filter(Boolean).join(' ')}
                                                </Typography>
                                                <Typography variant="body2">
                                                    <strong>Email:</strong> {selectedClient.inquiry.contact.email}
                                                </Typography>
                                                {selectedClient.inquiry.contact.phone_number && (
                                                    <Typography variant="body2">
                                                        <strong>Phone:</strong> {selectedClient.inquiry.contact.phone_number}
                                                    </Typography>
                                                )}
                                            </Box>
                                        </Grid>
                                    </Grid>
                                ) : (
                                    <Box sx={{ textAlign: 'center', py: 4 }}>
                                        <Typography variant="body1" color="text.secondary" sx={{ mb: 1 }}>
                                            No inquiry history found for this client.
                                        </Typography>
                                        <Typography variant="body2" color="text.secondary">
                                            This client may have been created directly or the inquiry data is not linked.
                                        </Typography>
                                    </Box>
                                )}
                            </Box>

                            <Box hidden={currentTab !== 3} sx={{ p: 3 }}>
                                <Typography variant="h6" sx={{ mb: 2 }}>Invoices</Typography>
                                {(selectedClient.invoices?.length ?? 0) === 0 ? (
                                    <Typography variant="body1" color="text.secondary">
                                        No invoices for this client yet.
                                    </Typography>
                                ) : (
                                    <TableContainer>
                                        <Table>
                                            <TableHead>
                                                <TableRow>
                                                    <TableCell>Invoice</TableCell>
                                                    <TableCell>Project</TableCell>
                                                    <TableCell>Status</TableCell>
                                                    <TableCell>Amount</TableCell>
                                                    <TableCell>Due</TableCell>
                                                </TableRow>
                                            </TableHead>
                                            <TableBody>
                                                {selectedClient.invoices?.map((invoice) => (
                                                    <TableRow key={invoice.id}>
                                                        <TableCell>{invoice.invoice_number}</TableCell>
                                                        <TableCell>
                                                            <Link href={`/projects/${invoice.project_id}`}>
                                                                {invoice.project_name || 'Project'}
                                                            </Link>
                                                        </TableCell>
                                                        <TableCell>
                                                            <Chip label={invoice.status} size="small" />
                                                        </TableCell>
                                                        <TableCell>
                                                            {invoice.currency ? `${invoice.currency} ` : ''}{invoice.amount}
                                                        </TableCell>
                                                        <TableCell>{formatCalendarDate(invoice.due_date) || '—'}</TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </TableContainer>
                                )}
                            </Box>
                        </Box>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => { setViewDialogOpen(false); setSelectedClient(null); setCurrentTab(0); }}>
                        Close
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Create/Edit Client Dialog */}
            <Dialog
                open={formDialogOpen}
                onClose={() => setFormDialogOpen(false)}
                maxWidth="sm"
                fullWidth
            >
                <DialogTitle>
                    {editingClient ? 'Edit Client' : 'Create New Client'}
                </DialogTitle>
                <DialogContent>
                    <Box sx={{ pt: 2 }}>
                        <Grid container spacing={2}>
                            <Grid item xs={12} sm={6}>
                                <TextField
                                    fullWidth
                                    label="First Name"
                                    value={formData.first_name}
                                    onChange={(e) => handleFormChange('first_name', e.target.value)}
                                    error={!!formErrors.first_name}
                                    helperText={formErrors.first_name}
                                    required
                                />
                            </Grid>
                            <Grid item xs={12} sm={6}>
                                <TextField
                                    fullWidth
                                    label="Last Name"
                                    value={formData.last_name}
                                    onChange={(e) => handleFormChange('last_name', e.target.value)}
                                    error={!!formErrors.last_name}
                                    helperText={formErrors.last_name}
                                    required
                                />
                            </Grid>
                            <Grid item xs={12}>
                                <TextField
                                    fullWidth
                                    label="Email"
                                    type="email"
                                    value={formData.email}
                                    onChange={(e) => handleFormChange('email', e.target.value)}
                                    error={!!formErrors.email}
                                    helperText={formErrors.email}
                                    required
                                />
                            </Grid>
                            <Grid item xs={12}>
                                <TextField
                                    fullWidth
                                    label="Phone Number"
                                    value={formData.phone_number}
                                    onChange={(e) => handleFormChange('phone_number', e.target.value)}
                                    error={!!formErrors.phone_number}
                                    helperText={formErrors.phone_number}
                                />
                            </Grid>
                            <Grid item xs={12}>
                                <TextField
                                    fullWidth
                                    label="Company Name"
                                    value={formData.company_name}
                                    onChange={(e) => handleFormChange('company_name', e.target.value)}
                                    error={!!formErrors.company_name}
                                    helperText={formErrors.company_name}
                                />
                            </Grid>
                        </Grid>
                    </Box>
                </DialogContent>
                <DialogActions>
                    <Button
                        onClick={() => setFormDialogOpen(false)}
                        disabled={isSubmitting}
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleSubmit}
                        variant="contained"
                        disabled={isSubmitting}
                        startIcon={isSubmitting ? <CircularProgress size={16} /> : null}
                    >
                        {isSubmitting
                            ? (editingClient ? 'Updating...' : 'Creating...')
                            : (editingClient ? 'Update Client' : 'Create Client')
                        }
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <Dialog
                open={deleteDialogOpen}
                onClose={() => setDeleteDialogOpen(false)}
                maxWidth="sm"
                fullWidth
            >
                <DialogTitle>Archive Client</DialogTitle>
                <DialogContent>
                    <Typography variant="body1">
                        Are you sure you want to archive this client? This action will hide them from the main list but preserve all project data.
                    </Typography>
                    {deletingClient && (
                        <Box sx={{ mt: 2, p: 2, bgcolor: 'grey.50', borderRadius: 1 }}>
                            <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                {deletingClient.contact.first_name} {deletingClient.contact.last_name}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                                {deletingClient.contact.email}
                            </Typography>
                        </Box>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleteDialogOpen(false)}>
                        Cancel
                    </Button>
                    <Button
                        onClick={handleDelete}
                        color="error"
                        variant="contained"
                    >
                        Archive Client
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Notification Snackbar */}
            <Snackbar
                open={!!notification}
                autoHideDuration={6000}
                onClose={() => setNotification(null)}
            >
                <Alert
                    onClose={() => setNotification(null)}
                    severity={notification?.severity || 'info'}
                    sx={{ width: '100%' }}
                >
                    {notification?.message}
                </Alert>
            </Snackbar>
        </Box>
    );
}
