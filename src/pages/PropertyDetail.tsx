import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowLeft, Heart, MapPin, Home, Maximize, Phone, MessageCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { ReportDialog } from "@/components/ReportDialog";

const PropertyDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [property, setProperty] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isFavorite, setIsFavorite] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  useEffect(() => {
    fetchProperty();
    checkFavorite();
  }, [id]);

  const fetchProperty = async () => {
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
        .eq("id", id)
        .single();

      if (error) throw error;
      setProperty(data);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error loading property",
        description: error.message,
      });
      navigate("/");
    } finally {
      setLoading(false);
    }
  };

  const checkFavorite = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data } = await supabase
      .from("favorites")
      .select("id")
      .eq("user_id", user.id)
      .eq("property_id", id)
      .maybeSingle();

    setIsFavorite(!!data);
  };

  const toggleFavorite = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    try {
      if (isFavorite) {
        await supabase
          .from("favorites")
          .delete()
          .eq("user_id", user.id)
          .eq("property_id", id);
        setIsFavorite(false);
        toast({ title: "Removed from favorites" });
      } else {
        await supabase
          .from("favorites")
          .insert({ user_id: user.id, property_id: id });
        setIsFavorite(true);
        toast({ title: "Added to favorites" });
      }
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    }
  };

  const handleChat = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !property) return;

    // Prevent chatting with yourself
    if (user.id === property.seller_id) {
      toast({
        title: "Cannot chat",
        description: "You cannot chat on your own property listing",
      });
      return;
    }

    try {
      // Check if chat already exists
      const { data: existingChat } = await supabase
        .from("chats")
        .select("id")
        .eq("property_id", property.id)
        .eq("buyer_id", user.id)
        .maybeSingle();

      if (existingChat) {
        navigate(`/chat/${existingChat.id}`);
        return;
      }

      // Create new chat
      const { data: newChat, error } = await supabase
        .from("chats")
        .insert({
          property_id: property.id,
          buyer_id: user.id,
          seller_id: property.seller_id,
        })
        .select()
        .single();

      if (error) throw error;

      navigate(`/chat/${newChat.id}`);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: error.message,
      });
    }
  };

  const formatPrice = (price: number) => {
    if (price >= 10000000) {
      return `₹${(price / 10000000).toFixed(2)} Cr`;
    } else if (price >= 100000) {
      return `₹${(price / 100000).toFixed(2)} Lac`;
    }
    return `₹${price.toLocaleString()}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (!property) return null;

  const images = property.images || [];

  return (
    <div className="min-h-screen bg-background pb-20">
      {/* Header */}
      <header className="sticky top-0 bg-background/95 backdrop-blur-sm border-b border-border z-40">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={toggleFavorite}>
              <Heart className={`h-5 w-5 ${isFavorite ? 'fill-destructive text-destructive' : ''}`} />
            </Button>
            <ReportDialog propertyId={property.id} />
          </div>
        </div>
      </header>

      {/* Image Gallery */}
      <div className="relative aspect-video max-w-4xl mx-auto">
        {images.length > 0 ? (
          <>
            <img
              src={images[currentImageIndex]}
              alt={property.title}
              className="w-full h-full object-cover"
            />
            {images.length > 1 && (
              <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-2">
                {images.map((_: any, index: number) => (
                  <button
                    key={index}
                    onClick={() => setCurrentImageIndex(index)}
                    className={`h-2 rounded-full transition-all ${
                      index === currentImageIndex ? 'w-8 bg-white' : 'w-2 bg-white/50'
                    }`}
                  />
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="w-full h-full bg-muted flex items-center justify-center">
            <Home className="h-16 w-16 text-muted-foreground" />
          </div>
        )}
      </div>

      {/* Content */}
      <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {/* Title and Price */}
        <div>
          <div className="flex items-start justify-between gap-4 mb-2">
            <h1 className="text-2xl font-bold">{property.title}</h1>
            <Badge>{property.property_type}</Badge>
          </div>
          <p className="text-3xl font-bold text-primary">{formatPrice(property.price)}</p>
        </div>

        {/* Quick Info */}
        <div className="flex items-center gap-6 text-muted-foreground">
          <div className="flex items-center gap-2">
            <Home className="h-5 w-5" />
            <span>{property.bhk} BHK</span>
          </div>
          <div className="flex items-center gap-2">
            <Maximize className="h-5 w-5" />
            <span>{property.sqft} sqft</span>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5" />
            <span>{property.location}</span>
          </div>
        </div>

        {/* Description */}
        {property.description && (
          <Card>
            <CardContent className="pt-6">
              <h2 className="font-semibold mb-2">Description</h2>
              <p className="text-muted-foreground">{property.description}</p>
            </CardContent>
          </Card>
        )}

        {/* Seller Info */}
        <Card>
          <CardContent className="pt-6">
            <h2 className="font-semibold mb-4">Seller Information</h2>
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="h-10 w-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold">
                  {property.profiles?.full_name?.charAt(0) || 'S'}
                </div>
                <div>
                  <p className="font-medium">{property.profiles?.full_name || 'Seller'}</p>
                  <p className="text-sm text-muted-foreground">{property.profiles?.phone}</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Action Buttons */}
        <div className="fixed bottom-0 left-0 right-0 p-4 bg-background border-t">
          <div className="max-w-4xl mx-auto flex gap-3">
            <Button
              variant="outline"
              className="flex-1 gap-2"
              onClick={() => window.location.href = `tel:${property.profiles?.phone}`}
            >
              <Phone className="h-4 w-4" />
              Call
            </Button>
            <Button
              className="flex-1 gap-2"
              onClick={handleChat}
            >
              <MessageCircle className="h-4 w-4" />
              Chat
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
};

export default PropertyDetail;
