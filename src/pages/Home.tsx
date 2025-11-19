import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { PropertyCard } from "@/components/PropertyCard";
import { NavigationBar } from "@/components/NavigationBar";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, SlidersHorizontal, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

const Home = () => {
  const [properties, setProperties] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    checkAuth();
    fetchProperties();
  }, []);

  const checkAuth = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      navigate("/auth");
    }
  };

  const fetchProperties = async () => {
    try {
      const { data, error } = await supabase
        .from("properties")
        .select(`
          *,
          profiles:seller_id (
            full_name,
            phone
          )
        `)
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setProperties(data || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error fetching properties",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleFavoriteToggle = async (propertyId: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    try {
      const { error } = await supabase
        .from("favorites")
        .insert({ user_id: user.id, property_id: propertyId });

      if (error) {
        if (error.code === "23505") {
          await supabase
            .from("favorites")
            .delete()
            .eq("user_id", user.id)
            .eq("property_id", propertyId);
        } else {
          throw error;
        }
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    }
  };

  const filteredProperties = properties.filter((property) =>
    property.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    property.location.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* Header */}
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-lg mx-auto px-4 py-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold">Archit Plan</h1>
              <p className="text-sm text-muted-foreground">Find your dream home</p>
            </div>
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => navigate("/architect")}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" />
              AI Plans
            </Button>
          </div>
          
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search location or property..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <Button variant="outline" size="icon">
              <SlidersHorizontal className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
            <Badge variant="secondary" className="cursor-pointer whitespace-nowrap">All</Badge>
            <Badge variant="outline" className="cursor-pointer whitespace-nowrap">1 BHK</Badge>
            <Badge variant="outline" className="cursor-pointer whitespace-nowrap">2 BHK</Badge>
            <Badge variant="outline" className="cursor-pointer whitespace-nowrap">3 BHK</Badge>
            <Badge variant="outline" className="cursor-pointer whitespace-nowrap">Villa</Badge>
            <Badge variant="outline" className="cursor-pointer whitespace-nowrap">Apartment</Badge>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-lg mx-auto px-4 py-6">
        {loading ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">Loading properties...</p>
          </div>
        ) : filteredProperties.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">No properties found</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {filteredProperties.map((property) => (
              <PropertyCard
                key={property.id}
                id={property.id}
                title={property.title}
                price={property.price}
                location={property.location}
                bhk={property.bhk}
                sqft={property.sqft}
                image={property.images?.[0] || "https://images.unsplash.com/photo-1560518883-ce09059eeffa"}
                propertyType={property.property_type}
                onFavoriteToggle={handleFavoriteToggle}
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

export default Home;
