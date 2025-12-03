import { NavigationBar } from "@/components/NavigationBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ArrowLeft, LogOut, Edit, Trash2, Home, Shield, Heart } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useEffect, useState } from "react";

interface Property {
  id: string;
  title: string;
  price: number;
  location: string;
  bhk: number;
  sqft: number;
  images: string[];
  is_active: boolean;
}

interface FavoriteProperty extends Property {
  favorite_id: string;
}

const Profile = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [properties, setProperties] = useState<Property[]>([]);
  const [favorites, setFavorites] = useState<FavoriteProperty[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingFavorites, setLoadingFavorites] = useState(true);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    fetchUserProperties();
    fetchFavorites();
    checkAdminRole();
  }, []);

  const fetchUserProperties = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase
        .from("properties")
        .select("*")
        .eq("seller_id", user.id)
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

  const fetchFavorites = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase
        .from("favorites")
        .select(`
          id,
          property_id,
          properties (
            id,
            title,
            price,
            location,
            bhk,
            sqft,
            images,
            is_active
          )
        `)
        .eq("user_id", user.id);

      if (error) throw error;
      
      const favoriteProperties = (data || [])
        .filter(fav => fav.properties)
        .map(fav => ({
          ...fav.properties as Property,
          favorite_id: fav.id
        }));
      
      setFavorites(favoriteProperties);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error loading favorites",
        description: error.message,
      });
    } finally {
      setLoadingFavorites(false);
    }
  };

  const handleRemoveFavorite = async (favoriteId: string) => {
    try {
      const { error } = await supabase
        .from("favorites")
        .delete()
        .eq("id", favoriteId);

      if (error) throw error;

      setFavorites(favorites.filter(f => f.favorite_id !== favoriteId));
      toast({
        title: "Removed from favorites",
        description: "Property removed from your favorites.",
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    }
  };

  const checkAdminRole = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();

      if (!error && data) {
        setIsAdmin(true);
      }
    } catch (error) {
      // Silently fail - user is not admin
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;

    try {
      const { error } = await supabase
        .from("properties")
        .delete()
        .eq("id", deleteId);

      if (error) throw error;

      toast({
        title: "Property deleted",
        description: "Your property has been removed successfully.",
      });

      setProperties(properties.filter(p => p.id !== deleteId));
      setDeleteId(null);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Delete failed",
        description: error.message,
      });
    }
  };

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();
    
    if (error) {
      toast({
        variant: "destructive",
        title: "Error signing out",
        description: error.message,
      });
    } else {
      navigate("/auth");
    }
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold">Profile</h1>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-6 space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Home className="h-5 w-5" />
              My Properties
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading...</p>
            ) : properties.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground mb-4">No properties uploaded yet</p>
                <Button onClick={() => navigate("/add-property")}>
                  Upload Property
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                {properties.map((property) => (
                  <div
                    key={property.id}
                    className="flex gap-3 p-3 rounded-lg border border-border hover:bg-accent/50 transition-colors"
                  >
                    {property.images[0] && (
                      <img
                        src={property.images[0]}
                        alt={property.title}
                        className="w-20 h-20 rounded-md object-cover"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold truncate">{property.title}</h3>
                      <p className="text-sm text-muted-foreground">{property.location}</p>
                      <p className="text-sm font-medium mt-1">₹{property.price.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">
                        {property.bhk} BHK • {property.sqft} sq ft
                      </p>
                    </div>
                    <div className="flex flex-col gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => navigate(`/edit-property/${property.id}`)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDeleteId(property.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Favorite Properties */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Heart className="h-5 w-5 text-red-500" />
              Favorite Properties
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loadingFavorites ? (
              <p className="text-sm text-muted-foreground">Loading...</p>
            ) : favorites.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground mb-4">No favorite properties yet</p>
                <Button onClick={() => navigate("/")}>
                  Browse Properties
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                {favorites.map((property) => (
                  <div
                    key={property.favorite_id}
                    className="flex gap-3 p-3 rounded-lg border border-border hover:bg-accent/50 transition-colors cursor-pointer"
                    onClick={() => navigate(`/property/${property.id}`)}
                  >
                    {property.images?.[0] && (
                      <img
                        src={property.images[0]}
                        alt={property.title}
                        className="w-20 h-20 rounded-md object-cover"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold truncate">{property.title}</h3>
                      <p className="text-sm text-muted-foreground">{property.location}</p>
                      <p className="text-sm font-medium mt-1">₹{property.price.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">
                        {property.bhk} BHK • {property.sqft} sq ft
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-500 hover:text-red-600 hover:bg-red-50"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveFavorite(property.favorite_id);
                      }}
                    >
                      <Heart className="h-4 w-4 fill-current" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {isAdmin && (
              <Button 
                variant="outline" 
                className="w-full gap-2"
                onClick={() => navigate("/admin")}
              >
                <Shield className="h-4 w-4" />
                Admin Panel
              </Button>
            )}
            <Button 
              variant="destructive" 
              className="w-full gap-2"
              onClick={handleSignOut}
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </CardContent>
        </Card>
      </main>

      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Property</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this property? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <NavigationBar />
    </div>
  );
};

export default Profile;
