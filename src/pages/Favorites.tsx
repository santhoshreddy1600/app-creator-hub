import { useState, useEffect } from "react";
import { NavigationBar } from "@/components/NavigationBar";
import { PropertyCard } from "@/components/PropertyCard";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

const Favorites = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [favorites, setFavorites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchFavorites();
  }, []);

  const fetchFavorites = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate("/auth");
        return;
      }

      const { data, error } = await supabase
        .from("favorites")
        .select(`
          id,
          properties (
            id,
            title,
            price,
            location,
            bhk,
            sqft,
            images,
            property_type
          )
        `)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setFavorites(data || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error loading favorites",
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
      await supabase
        .from("favorites")
        .delete()
        .eq("user_id", user.id)
        .eq("property_id", propertyId);

      setFavorites(favorites.filter(fav => fav.properties.id !== propertyId));
      
      toast({
        title: "Removed from favorites",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    }
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold">My Favorites</h1>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-6">
        {loading ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">Loading favorites...</p>
          </div>
        ) : favorites.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">No favorite properties yet</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {favorites.map((favorite) => (
              <PropertyCard
                key={favorite.id}
                id={favorite.properties.id}
                title={favorite.properties.title}
                price={favorite.properties.price}
                location={favorite.properties.location}
                bhk={favorite.properties.bhk}
                sqft={favorite.properties.sqft}
                image={favorite.properties.images?.[0] || "https://images.unsplash.com/photo-1560518883-ce09059eeffa"}
                propertyType={favorite.properties.property_type}
                isFavorite={true}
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

export default Favorites;
