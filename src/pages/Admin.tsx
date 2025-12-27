import { NavigationBar } from "@/components/NavigationBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ArrowLeft, Check, X, MessageCircle, Users, Trash2, Download, Briefcase, Search, MapPin } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import * as XLSX from "xlsx";
import { formatDistanceToNow } from "date-fns";

type ArchitectPlan = {
  id: string;
  user_id: string;
  sqft: number;
  bhk: number;
  facing: string;
  floors: number;
  plan_type: string;
  amount: number;
  payment_status: string;
  utr_number: string | null;
  created_at: string;
  width: number | null;
  length: number | null;
  profiles: {
    full_name: string | null;
    phone: string;
  } | null;
};

type AgentProfile = {
  id: string;
  full_name: string | null;
  phone: string;
  avatar_url: string | null;
  created_at: string;
};

const Admin = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  
  // State management
  const [plansWithUtr, setPlansWithUtr] = useState<ArchitectPlan[]>([]);
  const [plansWithoutUtr, setPlansWithoutUtr] = useState<ArchitectPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  
  // Agents list state
  const [agents, setAgents] = useState<AgentProfile[]>([]);
  const [loadingAgents, setLoadingAgents] = useState(false);
  
  // All users state
  const [allUsers, setAllUsers] = useState<AgentProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  
  // All properties state
  const [allProperties, setAllProperties] = useState<any[]>([]);
  const [loadingProperties, setLoadingProperties] = useState(false);
  
  // Search filters
  const [userSearch, setUserSearch] = useState("");
  const [agentSearch, setAgentSearch] = useState("");
  const [propertySearch, setPropertySearch] = useState("");

  // Filtered lists
  const filteredUsers = useMemo(() => {
    if (!userSearch.trim()) return allUsers;
    const search = userSearch.toLowerCase();
    return allUsers.filter(user => 
      user.full_name?.toLowerCase().includes(search) ||
      user.phone?.toLowerCase().includes(search)
    );
  }, [allUsers, userSearch]);

  const filteredAgents = useMemo(() => {
    if (!agentSearch.trim()) return agents;
    const search = agentSearch.toLowerCase();
    return agents.filter(agent => 
      agent.full_name?.toLowerCase().includes(search) ||
      agent.phone?.toLowerCase().includes(search)
    );
  }, [agents, agentSearch]);

  const filteredProperties = useMemo(() => {
    if (!propertySearch.trim()) return allProperties;
    const search = propertySearch.toLowerCase();
    return allProperties.filter(property => 
      property.location?.toLowerCase().includes(search) ||
      property.title?.toLowerCase().includes(search) ||
      property.profiles?.full_name?.toLowerCase().includes(search) ||
      property.profiles?.phone?.toLowerCase().includes(search)
    );
  }, [allProperties, propertySearch]);

  useEffect(() => {
    const checkAdminAccess = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast({
          variant: "destructive",
          title: "Authentication required",
          description: "Please sign in to access admin panel.",
        });
        navigate("/auth");
        return;
      }

      // Check if user has admin role
      const { data: roles, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id)
        .eq("role", "admin")
        .maybeSingle();

      if (error || !roles) {
        toast({
          variant: "destructive",
          title: "Access denied",
          description: "You don't have admin permissions. Please contact support to get admin access.",
        });
        navigate("/");
        return;
      }

      setIsAdmin(true);
      
      // Also give admin the agent role so they can see agent interface
      const { error: agentRoleError } = await supabase.rpc("add_agent_role");
      
      if (agentRoleError) {
        console.error("Failed to assign agent role to admin:", agentRoleError);
      }
      
      fetchPlans();
      fetchAgents();
      fetchAllUsers();
      fetchAllProperties();
    };

    checkAdminAccess();
  }, [navigate, toast]);

  const fetchPlans = async () => {
    try {
      const { data, error } = await supabase
        .from("architect_plans")
        .select(`
          *,
          profiles (
            full_name,
            phone
          )
        `)
        .in("payment_status", ["pending", "processing"])
        .order("created_at", { ascending: false });

      if (error) throw error;
      
      // Split plans into two categories - with UTR (submitted) and without UTR (pending)
      const withUtr = (data || []).filter(plan => plan.utr_number && plan.payment_status === "processing");
      const withoutUtr = (data || []).filter(plan => !plan.utr_number || plan.payment_status === "pending");
      
      setPlansWithUtr(withUtr);
      setPlansWithoutUtr(withoutUtr);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching plans",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const fetchAgents = async () => {
    setLoadingAgents(true);
    try {
      // Get all users with agent role
      const { data: agentRoles, error: rolesError } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "agent");

      if (rolesError) throw rolesError;

      if (!agentRoles || agentRoles.length === 0) {
        setAgents([]);
        return;
      }

      // Get profiles for all agents
      const agentIds = agentRoles.map(role => role.user_id);
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("*")
        .in("id", agentIds)
        .order("created_at", { ascending: false });

      if (profilesError) throw profilesError;

      setAgents(profiles || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching agents",
        description: error.message,
      });
    } finally {
      setLoadingAgents(false);
    }
  };

  const fetchAllUsers = async () => {
    setLoadingUsers(true);
    try {
      const { data: profiles, error } = await supabase
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;

      setAllUsers(profiles || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching users",
        description: error.message,
      });
    } finally {
      setLoadingUsers(false);
    }
  };

  const fetchAllProperties = async () => {
    setLoadingProperties(true);
    try {
      const { data, error } = await supabase
        .from("properties")
        .select(`
          *,
          profiles (
            full_name,
            phone
          )
        `)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setAllProperties(data || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching properties",
        description: error.message,
      });
    } finally {
      setLoadingProperties(false);
    }
  };

  const handleDeleteProperty = async (propertyId: string) => {
    if (!confirm("Are you sure you want to delete this property? This action cannot be undone.")) {
      return;
    }

    try {
      const { error } = await supabase
        .from("properties")
        .delete()
        .eq("id", propertyId);

      if (error) throw error;

      toast({
        title: "Property deleted",
        description: "The property has been successfully deleted.",
      });

      fetchAllProperties();
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error deleting property",
        description: error.message,
      });
    }
  };

  const handleDeleteAgent = async (agentId: string) => {
    if (!confirm("Are you sure you want to delete this agent account? This action cannot be undone.")) {
      return;
    }

    try {
      const { data, error } = await supabase.functions.invoke("delete-agent", {
        body: { agentId },
      });

      if (error) throw error;

      if (!data.success) {
        throw new Error(data.error || "Failed to delete agent");
      }

      toast({
        title: "Agent deleted",
        description: "The agent account has been successfully deleted.",
      });

      fetchAgents();
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error deleting agent",
        description: error.message,
      });
    }
  };

  const exportToExcel = (data: any[], filename: string) => {
    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Sheet1");
    XLSX.writeFile(workbook, filename);
    
    toast({
      title: "Export successful",
      description: `${filename} has been downloaded`,
    });
  };

  const handleExportAgents = () => {
    const exportData = agents.map((agent, index) => ({
      "S.No": index + 1,
      "Name": agent.full_name || "N/A",
      "Phone": agent.phone,
      "Joined Date": new Date(agent.created_at).toLocaleDateString(),
    }));

    exportToExcel(exportData, "agents_list.xlsx");
  };

  const handleExportUsers = () => {
    const exportData = allUsers.map((user, index) => ({
      "S.No": index + 1,
      "Name": user.full_name || "N/A",
      "Phone": user.phone,
      "Joined Date": new Date(user.created_at).toLocaleDateString(),
    }));

    exportToExcel(exportData, "users_list.xlsx");
  };

  const handleAutoGenerateUsers = async () => {
    try {
      toast({
        title: "Generating...",
        description: "Creating users data file in cloud storage",
      });

      const { data, error } = await supabase.functions.invoke("auto-export-user");

      if (error) throw error;

      toast({
        title: "Success!",
        description: data.message || "Users data file generated and saved to cloud storage. You can access it from the storage panel.",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Generation failed",
        description: error.message,
      });
    }
  };

  const handleAutoGenerateAgents = async () => {
    try {
      toast({
        title: "Generating...",
        description: "Creating agents data file in cloud storage",
      });

      const { data, error } = await supabase.functions.invoke("auto-export-agent");

      if (error) throw error;

      toast({
        title: "Success!",
        description: data.message || "Agents data file generated and saved to cloud storage. You can access it from the storage panel.",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Generation failed",
        description: error.message,
      });
    }
  };


  const handleApprove = async (planId: string) => {
    try {
      const { error } = await supabase
        .from("architect_plans")
        .update({ payment_status: "approved" })
        .eq("id", planId);

      if (error) throw error;

      // Find the plan to determine type
      const plan = [...plansWithUtr, ...plansWithoutUtr].find(p => p.id === planId);
      
      if (plan) {
        // Check if it's a video request or floor plan
        const isVideoRequest = plan.plan_type === "video";
        const functionName = isVideoRequest ? "generate-home-video" : "generate-house-plan";
        
        toast({
          title: "Request approved",
          description: isVideoRequest 
            ? "Generating home video... This may take several minutes." 
            : "Generating floor plan... This may take a moment.",
        });

        const { data, error: genError } = await supabase.functions.invoke(functionName, {
          body: {
            planId: plan.id,
            sqft: plan.sqft,
            bhk: plan.bhk,
            facing: plan.facing,
            width: plan.width,
            length: plan.length,
            floors: plan.floors,
          },
        });

        if (genError) {
          let errorMessage = isVideoRequest
            ? "Failed to start home video generation. Please try again."
            : "Failed to generate floor plan. Please try again.";

          const status = (genError as any)?.status;
          const msg = genError.message || "";

          // Handle rate limit / quota errors
          if (
            status === 429 ||
            msg.includes("429") ||
            msg.includes("RESOURCE_EXHAUSTED") ||
            msg.toLowerCase().includes("quota")
          ) {
            errorMessage = "Video generation quota exceeded. Please wait and try again, or increase the video API quota/billing.";
          } else if (msg.includes("payment") || msg.includes("credits")) {
            errorMessage = "AI service requires additional credits. Please add credits to your Lovable workspace to continue. Visit Settings → Workspace → Usage.";
          } else if (msg.includes("fetch failed")) {
            errorMessage = "Network error. Please check your connection and try again.";
          } else if (msg.includes("timeout")) {
            errorMessage = "Generation timed out. The AI service may be busy. Please try again in a few minutes.";
          } else if (msg.includes("capacity")) {
            errorMessage = "AI service is at capacity. Please try again in a few minutes.";
          } else if (msg.includes("loading")) {
            errorMessage = "AI model is loading. Please wait a moment and try again.";
          } else if (msg) {
            errorMessage = msg;
          }

          toast({
            variant: "destructive",
            title: "Generation failed",
            description: errorMessage,
            duration: 8000,
          });
        } else if (data && (data.success === false || data.error)) {
          // Handle explicit error payloads
          let errorMessage = data.error || "An unexpected error occurred";

          if (data.errorType === "payment_required" || errorMessage.includes("credits")) {
            errorMessage = "AI service requires additional credits. Please add credits to your Lovable workspace. Visit Settings → Workspace → Usage.";
          }

          toast({
            variant: "destructive",
            title: "Generation failed",
            description: errorMessage,
            duration: 8000,
          });
        } else {
          toast({
            title: "Success!",
            description: isVideoRequest
              ? "Home video generation started. Users can watch room-by-room progress on the Architect page."
              : "Floor plan generated successfully",
          });
        }
      }

      fetchPlans();
    } catch (error: any) {
      let errorMessage = "Failed to approve plan. Please try again.";
      
      if (error.message?.includes("network") || error.message?.includes("fetch")) {
        errorMessage = "Network error. Please check your connection and try again.";
      } else if (error.message) {
        errorMessage = error.message;
      }

      toast({
        variant: "destructive",
        title: "Error approving plan",
        description: errorMessage,
      });
    }
  };

  const handleReject = async (planId: string) => {
    try {
      const { error } = await supabase
        .from("architect_plans")
        .update({ payment_status: "rejected" })
        .eq("id", planId);

      if (error) throw error;

      toast({
        title: "Plan rejected",
        description: "The plan request has been rejected.",
      });

      fetchPlans();
    } catch (error: any) {
      let errorMessage = "Failed to reject plan. Please try again.";
      
      if (error.message?.includes("network") || error.message?.includes("fetch")) {
        errorMessage = "Network error. Please check your connection and try again.";
      } else if (error.message) {
        errorMessage = error.message;
      }

      toast({
        variant: "destructive",
        title: "Error rejecting plan",
        description: errorMessage,
      });
    }
  };


  if (!isAdmin) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold">Admin Panel</h1>
          <div className="ml-auto flex gap-2">
            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => navigate("/admin-agent-manager")}
              className="gap-2"
            >
              <Briefcase className="h-4 w-4" />
              Agent Manager
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Summary Statistics */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Total Agents</CardDescription>
              <CardTitle className="text-3xl text-blue-600">{agents.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>UTRs Submitted</CardDescription>
              <CardTitle className="text-3xl text-green-600">{plansWithUtr.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Awaiting UTR</CardDescription>
              <CardTitle className="text-3xl text-orange-600">{plansWithoutUtr.length}</CardTitle>
            </CardHeader>
          </Card>
        </div>


        {/* All Users Management - Compact */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <Users className="h-5 w-5" />
                <div>
                  <CardTitle className="text-base">All Users ({allUsers.length})</CardTitle>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportUsers}
                  disabled={loadingUsers || allUsers.length === 0}
                >
                  <Download className="h-4 w-4 mr-1" />
                  Excel
                </Button>
                <Button
                  size="sm"
                  onClick={handleAutoGenerateUsers}
                  disabled={loadingUsers || allUsers.length === 0}
                >
                  <Download className="h-4 w-4 mr-1" />
                  Cloud
                </Button>
              </div>
            </div>
            {/* Search */}
            <div className="relative mt-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name or phone..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {loadingUsers ? (
              <p className="text-center text-muted-foreground py-4 text-sm">Loading...</p>
            ) : filteredUsers.length === 0 ? (
              <p className="text-center text-muted-foreground py-4 text-sm">
                {userSearch ? "No users match your search" : "No users yet"}
              </p>
            ) : (
              <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                {filteredUsers.slice(0, 30).map((user) => (
                  <div key={user.id} className="flex items-center gap-2 bg-muted/50 rounded-full px-3 py-1">
                    <Avatar className="h-6 w-6">
                      <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                        {user.full_name?.charAt(0).toUpperCase() || "U"}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-xs font-medium">{user.full_name || user.phone}</span>
                  </div>
                ))}
                {filteredUsers.length > 30 && (
                  <Badge variant="secondary" className="text-xs">+{filteredUsers.length - 30} more</Badge>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* All Properties Management */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-5 w-5" />
                <CardTitle>All Properties</CardTitle>
              </div>
              <Badge variant="outline">{filteredProperties.length} of {allProperties.length}</Badge>
            </div>
            <CardDescription>
              Search by location/address to find properties in specific areas
            </CardDescription>
            {/* Location Search */}
            <div className="relative mt-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by location, address, title, or owner..."
                value={propertySearch}
                onChange={(e) => setPropertySearch(e.target.value)}
                className="pl-9"
              />
            </div>
          </CardHeader>
          <CardContent>
            {loadingProperties ? (
              <p className="text-center text-muted-foreground py-8">Loading properties...</p>
            ) : filteredProperties.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                {propertySearch ? "No properties match your location search" : "No properties posted yet"}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">S.No</TableHead>
                      <TableHead>Title</TableHead>
                      <TableHead>Owner</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead>Price</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredProperties.map((property, index) => (
                      <TableRow key={property.id}>
                        <TableCell className="font-medium text-muted-foreground">
                          {index + 1}
                        </TableCell>
                        <TableCell className="font-medium max-w-xs truncate">
                          {property.title}
                        </TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium">{property.profiles?.full_name || "N/A"}</p>
                            <p className="text-xs text-muted-foreground">{property.profiles?.phone}</p>
                          </div>
                        </TableCell>
                        <TableCell className="max-w-xs">
                          <div className="flex items-center gap-1">
                            <MapPin className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                            <span className="truncate">{property.location}</span>
                          </div>
                        </TableCell>
                        <TableCell className="font-medium">₹{property.price.toLocaleString()}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{property.bhk} BHK</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={property.is_active ? "default" : "secondary"}>
                            {property.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDeleteProperty(property.id)}
                            className="text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Agents Management - Compact */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Users className="h-5 w-5" />
                <div>
                  <CardTitle className="text-base">All Agents ({agents.length})</CardTitle>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportAgents}
                  disabled={loadingAgents || agents.length === 0}
                >
                  <Download className="h-4 w-4 mr-1" />
                  Excel
                </Button>
                <Button
                  size="sm"
                  onClick={handleAutoGenerateAgents}
                  disabled={loadingAgents || agents.length === 0}
                >
                  <Download className="h-4 w-4 mr-1" />
                  Cloud
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate("/admin-chats")}
                >
                  <MessageCircle className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {/* Search */}
            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name or phone..."
                value={agentSearch}
                onChange={(e) => setAgentSearch(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
            {loadingAgents ? (
              <p className="text-center text-muted-foreground py-4 text-sm">Loading...</p>
            ) : filteredAgents.length === 0 ? (
              <p className="text-center text-muted-foreground py-4 text-sm">
                {agentSearch ? "No agents match your search" : "No agents yet"}
              </p>
            ) : (
              <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                {filteredAgents.slice(0, 30).map((agent) => (
                  <div key={agent.id} className="flex items-center gap-2 bg-blue-50 dark:bg-blue-900/20 rounded-full px-3 py-1 group">
                    <Avatar className="h-6 w-6">
                      <AvatarFallback className="bg-blue-600 text-white text-xs">
                        {agent.full_name?.charAt(0).toUpperCase() || "A"}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-xs font-medium">{agent.full_name || agent.phone}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => handleDeleteAgent(agent.id)}
                    >
                      <Trash2 className="h-3 w-3 text-destructive" />
                    </Button>
                  </div>
                ))}
                {filteredAgents.length > 30 && (
                  <Badge variant="secondary" className="text-xs">+{filteredAgents.length - 30} more</Badge>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* UTR Submitted - Ready for Approval */}
        <Card>
          <CardHeader>
            <CardTitle>UTR Submitted - Pending Approval</CardTitle>
            <CardDescription>
              Review and approve payment verification for plan generation requests
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-center text-muted-foreground py-8">Loading...</p>
            ) : plansWithUtr.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No requests with UTR submitted</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">S.No</TableHead>
                      <TableHead>User</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Plan Details</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>UTR Number</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plansWithUtr.map((plan, index) => (
                      <TableRow key={plan.id}>
                        <TableCell className="font-medium text-muted-foreground">
                          {index + 1}
                        </TableCell>
                        <TableCell className="font-medium">
                          {plan.profiles?.full_name || "Unknown"}
                        </TableCell>
                        <TableCell>{plan.profiles?.phone || "N/A"}</TableCell>
                        <TableCell>
                          {plan.bhk} BHK • {plan.sqft} sqft • {plan.facing}
                        </TableCell>
                        <TableCell>
                          <Badge variant={plan.plan_type === "3d" ? "default" : "secondary"}>
                            {plan.plan_type === "3d" ? "3D" : "2D"}
                          </Badge>
                        </TableCell>
                        <TableCell>₹{plan.amount}</TableCell>
                        <TableCell>
                          <code className="text-xs bg-muted px-2 py-1 rounded font-mono">
                            {plan.utr_number || "N/A"}
                          </code>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{plan.payment_status}</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {new Date(plan.created_at).toLocaleDateString()}
                        </TableCell>
                        <TableCell className="text-right space-x-2">
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => handleApprove(plan.id)}
                            className="gap-1"
                          >
                            <Check className="h-4 w-4" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => handleReject(plan.id)}
                            className="gap-1"
                          >
                            <X className="h-4 w-4" />
                            Reject
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Pending Payment/UTR Submission */}
        <Card>
          <CardHeader>
            <CardTitle>Awaiting UTR Submission</CardTitle>
            <CardDescription>
              Users who created requests but haven't submitted UTR numbers yet
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-center text-muted-foreground py-8">Loading...</p>
            ) : plansWithoutUtr.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No pending UTR submissions</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">S.No</TableHead>
                      <TableHead>User</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Plan Details</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>UTR Number</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plansWithoutUtr.map((plan, index) => (
                      <TableRow key={plan.id}>
                        <TableCell className="font-medium text-muted-foreground">
                          {index + 1}
                        </TableCell>
                        <TableCell className="font-medium">
                          {plan.profiles?.full_name || "Unknown"}
                        </TableCell>
                        <TableCell>{plan.profiles?.phone || "N/A"}</TableCell>
                        <TableCell>
                          {plan.bhk} BHK • {plan.sqft} sqft • {plan.facing}
                        </TableCell>
                        <TableCell>
                          <Badge variant={plan.plan_type === "3d" ? "default" : "secondary"}>
                            {plan.plan_type === "3d" ? "3D" : "2D"}
                          </Badge>
                        </TableCell>
                        <TableCell>₹{plan.amount}</TableCell>
                        <TableCell>
                          <span className="text-xs text-muted-foreground italic">Not submitted</span>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">Awaiting UTR</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {new Date(plan.created_at).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right space-x-2">
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => handleApprove(plan.id)}
                            className="gap-1"
                          >
                            <Check className="h-4 w-4" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => handleReject(plan.id)}
                            className="gap-1"
                          >
                            <X className="h-4 w-4" />
                            Reject
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      <NavigationBar />
    </div>
  );
};

export default Admin;
