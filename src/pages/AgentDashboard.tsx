import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { NavigationBar } from "@/components/NavigationBar";
import { PropertyCard } from "@/components/PropertyCard";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Briefcase, Clock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type Property = {
  id: string;
  title: string;
  description: string;
  price: number;
  location: string;
  bhk: number;
  sqft: number;
  images: string[];
  property_type: string;
  seller_id: string;
  is_active: boolean;
};

const AgentDashboard = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [propertyType, setPropertyType] = useState("all");
  const [subscriptionExpiry, setSubscriptionExpiry] = useState<Date | null>(null);
  const [isAgent, setIsAgent] = useState(false);

  useEffect(() => {
    checkAgentAccess();
  }, []);

  const checkAgentAccess = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    
    if (!session) {
      toast({
        variant: "destructive",
        title: "Authentication required",
        description: "Please sign in to access agent dashboard.",
      });
      navigate("/agent-auth");
      return;
    }

    // Check if user has agent role
    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", session.user.id)
      .eq("role", "agent")
      .maybeSingle();

    if (!roles) {
      toast({
        variant: "destructive",
        title: "Access denied",
        description: "You need an active agent subscription.",
      });
      navigate("/agent-subscription");
      return;
    }

    // Get subscription expiry date
    const { data: subscription } = await supabase
      .from("agent_subscriptions")
      .select("expires_at")
      .eq("agent_id", session.user.id)
      .eq("payment_status", "approved")
      .order("created_at", { ascending: false })
      .maybeSingle();

    if (subscription?.expires_at) {
      setSubscriptionExpiry(new Date(subscription.expires_at));
    }

    setIsAgent(true);
    fetchProperties();
  };

  const fetchProperties = async () => {
    try {
      const { data, error } = await supabase
        .from("properties")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setProperties(data || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error loading properties",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const filteredProperties = properties.filter((property) => {
    const matchesSearch =
      property.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      property.location.toLowerCase().includes(searchTerm.toLowerCase()) ||
      property.description?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesType =
      propertyType === "all" || property.property_type === propertyType;

    return matchesSearch && matchesType;
  });

  const getDaysRemaining = () => {
    if (!subscriptionExpiry) return null;
    const now = new Date();
    const diff = subscriptionExpiry.getTime() - now.getTime();
    const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
    return days > 0 ? days : 0;
  };

  if (!isAgent) {
    return null;
  }

  const daysRemaining = getDaysRemaining();

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <Briefcase className="h-6 w-6 text-primary" />
              <h1 className="text-2xl font-bold">Agent Dashboard</h1>
            </div>
            {daysRemaining !== null && (
              <Badge variant={daysRemaining < 2 ? "destructive" : "default"} className="gap-1">
                <Clock className="h-3 w-3" />
                {daysRemaining} days left
              </Badge>
            )}
          </div>

          {/* Subscription Info Card */}
          {subscriptionExpiry && (
            <Card className="mb-4">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Active Subscription</CardTitle>
                <CardDescription>
                  Your agent access expires on {subscriptionExpiry.toLocaleDateString()}
                </CardDescription>
              </CardHeader>
            </Card>
          )}

          {/* Search and Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                type="text"
                placeholder="Search by location, title..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={propertyType} onValueChange={setPropertyType}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Property type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="house">House</SelectItem>
                <SelectItem value="apartment">Apartment</SelectItem>
                <SelectItem value="villa">Villa</SelectItem>
                <SelectItem value="plot">Plot</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6">
        {loading ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">Loading properties...</p>
          </div>
        ) : filteredProperties.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">
              {searchTerm || propertyType !== "all"
                ? "No properties match your filters"
                : "No properties available"}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProperties.map((property) => (
              <PropertyCard
                key={property.id}
                id={property.id}
                title={property.title}
                price={property.price}
                location={property.location}
                bhk={property.bhk}
                sqft={property.sqft}
                image={property.images?.[0] || "/placeholder.svg"}
                propertyType={property.property_type}
                onClick={(id) => navigate(`/property/${id}`)}
              />
            ))}
          </div>
        )}
      </main>

      <NavigationBar />
    </div>
  );
};

export default AgentDashboard;
